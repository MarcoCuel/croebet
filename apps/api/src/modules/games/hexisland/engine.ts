import {
  ActionSchema, COSTS, countRoads, createRng, emptyResources, generateBoard, legalRoadEdges,
  PIECE_LIMITS, RESOURCES, roadConnects, tradeRatio, WIN_POINTS, BANK_STOCK,
  type ActionInput, type BoardState, type DevCard, type Resource, type Resources, type Rng, type Vertex,
} from "@croebet/shared/hexisland";
import type { GameEvent, Gain } from "./events.ts";
import { DEV_DECK, type GameState, type PlayerState } from "./state.ts";

export interface PlayerInit {
  id: PlayerState["id"];
  name: string;
}
export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };

/* ───────────── criação ───────────── */

/** 2–4 jogadores (o jogo oficial é 3–4; 2 serve para testes). */
export function createGame(opts: { boardSeed: number; privateSeed: number; players: PlayerInit[] }): GameState {
  const count = opts.players.length;
  if (count < 2 || count > 4) throw new Error("A partida suporta de 2 a 4 jogadores");
  const board = generateBoard(opts.boardSeed);
  const rng = createRng(opts.privateSeed ^ 0xa5a5a5a5);
  const turnOrder = createRng(opts.boardSeed ^ 0x5eed).shuffle(opts.players.map((_, seat) => seat));
  const deck: DevCard[] = [];
  for (const [card, qty] of Object.entries(DEV_DECK) as [DevCard, number][])
    for (let i = 0; i < qty; i++) deck.push(card);
  return {
    board,
    players: opts.players.map((p) => ({
      id: p.id, name: p.name, resources: emptyResources(),
      devCards: [], devCardsNew: [], knightsPlayed: 0,
    })),
    turnOrder,
    turnNumber: 0,
    turn: turnOrder[0]!,
    phase: { type: "setup", index: 0, step: "settlement", lastSettlement: null },
    dice: null,
    robberHex: board.robberHex,
    bank: { wood: BANK_STOCK, brick: BANK_STOCK, sheep: BANK_STOCK, wheat: BANK_STOCK, ore: BANK_STOCK },
    devDeck: rng.shuffle(deck),
    buildings: {},
    roads: {},
    longestRoad: { owner: null, length: 0 },
    largestArmy: { owner: null, size: 0 },
    devCardPlayed: false,
    trade: null,
    tradeSeq: 0,
    privateSeed: opts.privateSeed,
    rngCursor: 0,
    version: 0,
  };
}

/* ───────────── consultas ───────────── */

export const handSize = (p: PlayerState) => RESOURCES.reduce((n, r) => n + p.resources[r], 0);
const playerById = (s: GameState, id: string) => s.players.find((p) => p.id === id);
const setupSeat = (index: number, n: number) => (index < n ? index : 2 * n - 1 - index);
const countKind = (s: GameState, pid: string, kind: "settlement" | "city") =>
  Object.values(s.buildings).filter((b) => b.owner === pid && b.kind === kind).length;

export function victoryPoints(s: GameState, pid: string, includeHidden = true): number {
  let pts = 0;
  for (const b of Object.values(s.buildings))
    if (b.owner === pid) pts += b.kind === "city" ? 2 : 1;
  if (s.longestRoad.owner === pid) pts += 2;
  if (s.largestArmy.owner === pid) pts += 2;
  if (includeHidden) {
    const p = playerById(s, pid);
    if (p) pts += [...p.devCards, ...p.devCardsNew].filter((c) => c === "victoryPoint").length;
  }
  return pts;
}

/** Melhor taxa de troca com o banco: 4:1, 3:1 (porto geral) ou 2:1 (porto do recurso). */
export function longestRoadLength(s: BoardState, pid: string): number {
  const mine = new Set(Object.entries(s.roads).filter(([, o]) => o === pid).map(([e]) => e));
  if (mine.size === 0) return 0;
  let best = 0;
  const dfs = (vertex: string, used: Set<string>, len: number) => {
    best = Math.max(best, len);
    const b = s.buildings[vertex];
    if (len > 0 && b && b.owner !== pid) return; // construção rival interrompe a estrada
    for (const eid of s.board.vertices[vertex]!.edges) {
      if (!mine.has(eid) || used.has(eid)) continue;
      const e = s.board.edges[eid]!;
      const other = e.vertices[0] === vertex ? e.vertices[1] : e.vertices[0];
      used.add(eid);
      dfs(other, used, len + 1);
      used.delete(eid);
    }
  };
  const starts = new Set<string>();
  for (const eid of mine) for (const v of s.board.edges[eid]!.vertices) starts.add(v);
  for (const v of starts) dfs(v, new Set(), 0);
  return best;
}

/* ───────────── aplicação de ações ───────────── */

function cloneState(s: GameState): GameState {
  return {
    ...s, // board é imutável e compartilhado
    players: structuredClone(s.players),
    phase: structuredClone(s.phase),
    dice: s.dice ? [s.dice[0], s.dice[1]] : null,
    bank: { ...s.bank },
    devDeck: [...s.devDeck],
    buildings: structuredClone(s.buildings),
    roads: { ...s.roads },
    longestRoad: { ...s.longestRoad },
    largestArmy: { ...s.largestArmy },
    trade: s.trade ? structuredClone(s.trade) : null,
  };
}

function rngFor(s: GameState): Rng {
  s.rngCursor += 1;
  return createRng((s.privateSeed ^ Math.imul(s.rngCursor, 0x9e3779b1)) >>> 0);
}

const fail = (error: string): ActionResult => ({ ok: false, error });

/** Ponto único de entrada: valida, aplica e devolve novo estado + eventos. Nunca muta o original. */
export function applyAction(state: GameState, playerId: string, input: ActionInput): ActionResult {
  const parsed = ActionSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_action");
  const action = parsed.data;
  if (state.phase.type === "finished") return fail("game_over");
  const me0 = playerById(state, playerId);
  if (!me0) return fail("unknown_player");

  const s = cloneState(state);
  const me = playerById(s, playerId)!;
  const ev: GameEvent[] = [];
  const isTurn = s.players[s.turn]!.id === playerId;

  if (action.type !== "discard" && action.type !== "respondTrade" && !isTurn) return fail("not_your_turn");

  let err: string | null;
  switch (action.type) {
    case "rollDice": err = rollDice(s, me, ev); break;
    case "discard": err = discard(s, me, action.resources, ev); break;
    case "moveRobber": err = moveRobber(s, me, action.hex, ev); break;
    case "steal": err = steal(s, me, action.victim, ev); break;
    case "buildRoad": err = buildRoad(s, me, action.edge, ev); break;
    case "buildSettlement": err = buildSettlement(s, me, action.vertex, ev); break;
    case "buildCity": err = buildCity(s, me, action.vertex, ev); break;
    case "bankTrade": err = bankTrade(s, me, action.give, action.receive, ev); break;
    case "buyDevCard": err = buyDevCard(s, me, ev); break;
    case "playKnight": err = playKnight(s, me, ev); break;
    case "playRoadBuilding": err = playRoadBuilding(s, me, ev); break;
    case "playYearOfPlenty": err = playYearOfPlenty(s, me, action.resources, ev); break;
    case "playMonopoly": err = playMonopoly(s, me, action.resource, ev); break;
    case "offerTrade": err = offerTrade(s, me, action.give, action.want, action.to, ev); break;
    case "respondTrade": err = respondTrade(s, me, action.accept, ev); break;
    case "confirmTrade": err = confirmTrade(s, me, action.with, ev); break;
    case "cancelTrade": err = cancelTrade(s, ev); break;
    case "endTurn": err = endTurn(s, me, ev); break;
  }
  if (err) return fail(err);

  if (s.phase.type !== "setup" && s.phase.type !== "finished") {
    const cur = s.players[s.turn]!;
    const pts = victoryPoints(s, cur.id);
    if (pts >= WIN_POINTS) {
      s.phase = { type: "finished", winner: cur.id };
      ev.push({ type: "gameWon", player: cur.id, points: pts });
    }
  }
  s.version += 1;
  return { ok: true, state: s, events: ev };
}

/* ───────────── handlers ───────────── */

function rollDice(s: GameState, me: PlayerState, ev: GameEvent[]): string | null {
  if (s.phase.type !== "roll") return "wrong_phase";
  const rng = rngFor(s);
  const dice: [number, number] = [1 + rng.int(6), 1 + rng.int(6)];
  s.dice = dice;
  ev.push({ type: "diceRolled", player: me.id, dice });
  const total = dice[0] + dice[1];
  if (total === 7) {
    const pending: Record<string, number> = {};
    for (const p of s.players) if (handSize(p) > 7) pending[p.id] = Math.floor(handSize(p) / 2);
    if (Object.keys(pending).length > 0) {
      s.phase = { type: "discard", pending };
      ev.push({ type: "discardRequired", pending });
    } else s.phase = { type: "moveRobber", then: "main" };
  } else {
    produce(s, total, ev);
    s.phase = { type: "main" };
  }
  return null;
}

function produce(s: GameState, total: number, ev: GameEvent[]) {
  const claims: Record<Resource, Gain[]> = { wood: [], brick: [], sheep: [], wheat: [], ore: [] };
  for (const hex of Object.values(s.board.hexes)) {
    const res = hex.terrain;
    if (hex.token !== total || hex.id === s.robberHex || res === "desert") continue;
    for (const v of Object.values(s.board.vertices)) {
      const b = s.buildings[v.id];
      if (!b || !v.hexes.includes(hex.id)) continue;
      claims[res].push({
        player: b.owner, hex: hex.id, vertex: v.id, resource: res,
        amount: b.kind === "city" ? 2 : 1,
      });
    }
  }
  const gains: Gain[] = [];
  const blocked: Resource[] = [];
  for (const r of RESOURCES) {
    const list = claims[r];
    if (list.length === 0) continue;
    const demand = list.reduce((n, g) => n + g.amount, 0);
    if (demand <= s.bank[r]) gains.push(...list);
    else if (new Set(list.map((g) => g.player)).size === 1 && s.bank[r] > 0) {
      let left = s.bank[r]; // um único beneficiado leva o que restar
      for (const g of list) {
        const amount = Math.min(g.amount, left);
        if (amount > 0) gains.push({ ...g, amount });
        left -= amount;
      }
    } else blocked.push(r); // vários beneficiados e banco insuficiente: ninguém recebe
  }
  for (const g of gains) {
    playerById(s, g.player)!.resources[g.resource] += g.amount;
    s.bank[g.resource] -= g.amount;
  }
  if (gains.length || blocked.length) ev.push({ type: "resourcesProduced", gains, blocked });
}

function discard(s: GameState, me: PlayerState, res: Resources, ev: GameEvent[]): string | null {
  const ph = s.phase;
  if (ph.type !== "discard") return "wrong_phase";
  const need = ph.pending[me.id];
  if (need === undefined) return "not_required";
  const total = RESOURCES.reduce((n, r) => n + res[r], 0);
  if (total !== need) return "wrong_amount";
  if (RESOURCES.some((r) => res[r] > me.resources[r])) return "insufficient_resources";
  for (const r of RESOURCES) {
    me.resources[r] -= res[r];
    s.bank[r] += res[r];
  }
  delete ph.pending[me.id];
  ev.push({ type: "discarded", player: me.id, resources: res });
  if (Object.keys(ph.pending).length === 0) s.phase = { type: "moveRobber", then: "main" };
  return null;
}

function moveRobber(s: GameState, me: PlayerState, hexId: string, ev: GameEvent[]): string | null {
  const ph = s.phase;
  if (ph.type !== "moveRobber") return "wrong_phase";
  if (!s.board.hexes[hexId]) return "invalid_hex";
  if (hexId === s.robberHex) return "must_move";
  const from = s.robberHex;
  s.robberHex = hexId;
  ev.push({ type: "robberMoved", player: me.id, from, to: hexId });
  const victims = new Set<string>();
  for (const v of Object.values(s.board.vertices)) {
    const b = s.buildings[v.id];
    if (b && b.owner !== me.id && v.hexes.includes(hexId) && handSize(playerById(s, b.owner)!) > 0)
      victims.add(b.owner);
  }
  const list = [...victims];
  if (list.length === 0) s.phase = resume(ph.then);
  else if (list.length === 1) doSteal(s, me, list[0]!, ph.then, ev);
  else s.phase = { type: "steal", candidates: list, then: ph.then };
  return null;
}

function steal(s: GameState, me: PlayerState, victimId: string, ev: GameEvent[]): string | null {
  const ph = s.phase;
  if (ph.type !== "steal") return "wrong_phase";
  if (!ph.candidates.includes(victimId)) return "invalid_victim";
  doSteal(s, me, victimId, ph.then, ev);
  return null;
}

function doSteal(s: GameState, me: PlayerState, victimId: string, then: "roll" | "main", ev: GameEvent[]) {
  const victim = playerById(s, victimId)!;
  const hand: Resource[] = RESOURCES.flatMap((r) => Array<Resource>(victim.resources[r]).fill(r));
  const card = hand[rngFor(s).int(hand.length)]!;
  victim.resources[card] -= 1;
  me.resources[card] += 1;
  ev.push({ type: "stolen", from: victimId, to: me.id, resource: card });
  s.phase = resume(then);
}

function pay(s: GameState, p: PlayerState, cost: Partial<Resources>): string | null {
  if (RESOURCES.some((r) => (cost[r] ?? 0) > p.resources[r])) return "insufficient_resources";
  for (const r of RESOURCES) {
    p.resources[r] -= cost[r] ?? 0;
    s.bank[r] += cost[r] ?? 0;
  }
  return null;
}

function advanceSetup(s: GameState, index: number) {
  const next = index + 1;
  const n = s.players.length;
  if (next >= 2 * n) {
    s.turn = s.turnOrder[0]!;
    s.phase = { type: "roll" };
  } else {
    s.turn = s.turnOrder[setupSeat(next, n)]!;
    s.phase = { type: "setup", index: next, step: "settlement", lastSettlement: null };
  }
}

function buildRoad(s: GameState, me: PlayerState, edgeId: string, ev: GameEvent[]): string | null {
  const e = s.board.edges[edgeId];
  if (!e) return "invalid_edge";
  if (s.roads[edgeId]) return "occupied";
  if (countRoads(s, me.id) >= PIECE_LIMITS.road) return "no_pieces";
  const ph = s.phase;
  if (ph.type === "setup") {
    if (ph.step !== "road") return "wrong_phase";
    if (!ph.lastSettlement || !e.vertices.includes(ph.lastSettlement)) return "must_touch_last_settlement";
    s.roads[edgeId] = me.id;
    ev.push({ type: "roadBuilt", player: me.id, edge: edgeId });
    advanceSetup(s, ph.index);
    return null;
  }
  if (ph.type !== "main" && ph.type !== "roadBuilding") return "wrong_phase";
  if (!roadConnects(s, me.id, e)) return "not_connected";
  if (ph.type === "roadBuilding") {
    s.roads[edgeId] = me.id; // gratuita
    ev.push({ type: "roadBuilt", player: me.id, edge: edgeId });
    updateLongestRoad(s, ev);
    const remaining = ph.remaining - 1;
    s.phase = remaining > 0 && legalRoadEdges(s, me.id).length > 0 ? { ...ph, remaining } : resume(ph.then);
    return null;
  }
  const err = pay(s, me, COSTS.road);
  if (err) return err;
  s.roads[edgeId] = me.id;
  ev.push({ type: "roadBuilt", player: me.id, edge: edgeId });
  updateLongestRoad(s, ev);
  return null;
}

function grantSetupResources(s: GameState, me: PlayerState, v: Vertex, ev: GameEvent[]) {
  const gains: Gain[] = [];
  for (const hid of v.hexes) {
    const res = s.board.hexes[hid]!.terrain;
    if (res === "desert" || s.bank[res] <= 0) continue;
    me.resources[res] += 1;
    s.bank[res] -= 1;
    gains.push({ player: me.id, hex: hid, vertex: v.id, resource: res, amount: 1 });
  }
  if (gains.length) ev.push({ type: "resourcesProduced", gains, blocked: [] });
}

function buildSettlement(s: GameState, me: PlayerState, vid: string, ev: GameEvent[]): string | null {
  const v = s.board.vertices[vid];
  if (!v) return "invalid_vertex";
  if (s.buildings[vid]) return "occupied";
  if (v.neighbors.some((n) => s.buildings[n])) return "too_close";
  if (countKind(s, me.id, "settlement") >= PIECE_LIMITS.settlement) return "no_pieces";
  const ph = s.phase;
  if (ph.type === "setup") {
    if (ph.step !== "settlement") return "wrong_phase";
    s.buildings[vid] = { owner: me.id, kind: "settlement" };
    ev.push({ type: "settlementBuilt", player: me.id, vertex: vid });
    if (ph.index >= s.players.length) grantSetupResources(s, me, v, ev); // 2ª rodada
    s.phase = { type: "setup", index: ph.index, step: "road", lastSettlement: vid };
    return null;
  }
  if (ph.type !== "main") return "wrong_phase";
  if (!v.edges.some((e) => s.roads[e] === me.id)) return "not_connected";
  const err = pay(s, me, COSTS.settlement);
  if (err) return err;
  s.buildings[vid] = { owner: me.id, kind: "settlement" };
  ev.push({ type: "settlementBuilt", player: me.id, vertex: vid });
  updateLongestRoad(s, ev); // pode cortar a estrada de um rival
  return null;
}

function buildCity(s: GameState, me: PlayerState, vid: string, ev: GameEvent[]): string | null {
  if (s.phase.type !== "main") return "wrong_phase";
  const b = s.buildings[vid];
  if (!b || b.owner !== me.id || b.kind !== "settlement") return "no_settlement_here";
  if (countKind(s, me.id, "city") >= PIECE_LIMITS.city) return "no_pieces";
  const err = pay(s, me, COSTS.city);
  if (err) return err;
  b.kind = "city";
  ev.push({ type: "cityBuilt", player: me.id, vertex: vid });
  return null;
}

function bankTrade(
  s: GameState, me: PlayerState, give: Resource, receive: Resource, ev: GameEvent[],
): string | null {
  if (s.phase.type !== "main") return "wrong_phase";
  if (give === receive) return "same_resource";
  const ratio = tradeRatio(s, me.id, give);
  if (me.resources[give] < ratio) return "insufficient_resources";
  if (s.bank[receive] < 1) return "bank_empty";
  me.resources[give] -= ratio;
  s.bank[give] += ratio;
  me.resources[receive] += 1;
  s.bank[receive] -= 1;
  ev.push({ type: "bankTrade", player: me.id, give, giveCount: ratio, receive });
  return null;
}

function endTurn(s: GameState, me: PlayerState, ev: GameEvent[]): string | null {
  if (s.phase.type !== "main") return "wrong_phase";
  me.devCards.push(...me.devCardsNew);
  me.devCardsNew = [];
  s.devCardPlayed = false;
  s.trade = null;
  s.turnNumber += 1;
  s.turn = s.turnOrder[(s.turnOrder.indexOf(s.turn) + 1) % s.turnOrder.length]!;
  s.dice = null;
  s.phase = { type: "roll" };
  ev.push({ type: "turnEnded", from: me.id, to: s.players[s.turn]!.id });
  return null;
}

function updateLongestRoad(s: GameState, ev: GameEvent[]) {
  const lens = s.players.map((p) => ({ id: p.id, len: longestRoadLength(s, p.id) }));
  const max = Math.max(...lens.map((l) => l.len));
  const prev = s.longestRoad.owner;
  let owner: string | null = null;
  if (max >= 5) {
    const top = lens.filter((l) => l.len === max);
    if (prev && top.some((t) => t.id === prev)) owner = prev; // empate: quem já tem, mantém
    else if (top.length === 1) owner = top[0]!.id;
  }
  s.longestRoad = { owner, length: owner ? max : 0 };
  if (owner !== prev) ev.push({ type: "longestRoadChanged", from: prev, to: owner, length: s.longestRoad.length });
}

/* ───────────── passo 3: cartas de desenvolvimento e trocas ───────────── */

const resume = (then: "roll" | "main"): GameState["phase"] => (then === "roll" ? { type: "roll" } : { type: "main" });

function buyDevCard(s: GameState, me: PlayerState, ev: GameEvent[]): string | null {
  if (s.phase.type !== "main") return "wrong_phase";
  if (s.devDeck.length === 0) return "deck_empty";
  const err = pay(s, me, COSTS.devCard);
  if (err) return err;
  const card = s.devDeck.pop()!;
  me.devCardsNew.push(card);
  ev.push({ type: "devCardBought", player: me.id, card, remaining: s.devDeck.length });
  return null;
}

/** Valida e consome a carta: só antes ou depois da rolagem, 1 por turno, nunca a comprada neste turno. */
function takeCard(s: GameState, me: PlayerState, card: DevCard): string | null {
  if (s.phase.type !== "roll" && s.phase.type !== "main") return "wrong_phase";
  if (s.devCardPlayed) return "already_played";
  const i = me.devCards.indexOf(card);
  if (i < 0) return me.devCardsNew.includes(card) ? "bought_this_turn" : "no_card";
  me.devCards.splice(i, 1);
  s.devCardPlayed = true;
  return null;
}

function updateLargestArmy(s: GameState, me: PlayerState, ev: GameEvent[]) {
  if (me.knightsPlayed >= 3 && me.knightsPlayed > s.largestArmy.size) {
    const prev = s.largestArmy.owner;
    s.largestArmy = { owner: me.id, size: me.knightsPlayed };
    if (prev !== me.id) ev.push({ type: "largestArmyChanged", from: prev, to: me.id, size: me.knightsPlayed });
  }
}

function playKnight(s: GameState, me: PlayerState, ev: GameEvent[]): string | null {
  const then = s.phase.type === "roll" ? "roll" : "main";
  const err = takeCard(s, me, "knight");
  if (err) return err;
  me.knightsPlayed += 1;
  ev.push({ type: "knightPlayed", player: me.id });
  updateLargestArmy(s, me, ev);
  s.phase = { type: "moveRobber", then };
  return null;
}

function playRoadBuilding(s: GameState, me: PlayerState, ev: GameEvent[]): string | null {
  const then = s.phase.type === "roll" ? "roll" : "main";
  const left = PIECE_LIMITS.road - countRoads(s, me.id);
  if (left < 1 || legalRoadEdges(s, me.id).length === 0) return "no_legal_road";
  const err = takeCard(s, me, "roadBuilding");
  if (err) return err;
  ev.push({ type: "roadBuildingPlayed", player: me.id });
  s.phase = { type: "roadBuilding", remaining: Math.min(2, left), then };
  return null;
}

function playYearOfPlenty(
  s: GameState, me: PlayerState, picks: [Resource, Resource], ev: GameEvent[],
): string | null {
  const want = emptyResources();
  want[picks[0]] += 1;
  want[picks[1]] += 1;
  if (RESOURCES.some((r) => want[r] > s.bank[r])) return "bank_empty";
  const err = takeCard(s, me, "yearOfPlenty");
  if (err) return err;
  for (const r of RESOURCES) {
    me.resources[r] += want[r];
    s.bank[r] -= want[r];
  }
  ev.push({ type: "yearOfPlentyPlayed", player: me.id, resources: picks });
  return null;
}

function playMonopoly(s: GameState, me: PlayerState, r: Resource, ev: GameEvent[]): string | null {
  const err = takeCard(s, me, "monopoly");
  if (err) return err;
  const taken: Record<string, number> = {};
  for (const p of s.players) {
    if (p.id === me.id || p.resources[r] === 0) continue;
    taken[p.id] = p.resources[r];
    me.resources[r] += p.resources[r];
    p.resources[r] = 0;
  }
  ev.push({ type: "monopolyPlayed", player: me.id, resource: r, taken });
  return null;
}

const sumRes = (r: Resources) => RESOURCES.reduce((n, k) => n + r[k], 0);

function offerTrade(
  s: GameState, me: PlayerState, give: Resources, want: Resources, to: string[] | undefined, ev: GameEvent[],
): string | null {
  if (s.phase.type !== "main") return "wrong_phase";
  if (s.trade) return "trade_open";
  if (sumRes(give) === 0 || sumRes(want) === 0) return "empty_offer";
  if (RESOURCES.some((r) => give[r] > 0 && want[r] > 0)) return "same_resource";
  if (RESOURCES.some((r) => give[r] > me.resources[r])) return "insufficient_resources";
  const others: string[] = s.players.filter((p) => p.id !== me.id).map((p) => p.id);
  const targets = to && to.length > 0 ? [...new Set(to)] : others;
  if (targets.some((t) => !others.includes(t))) return "invalid_target";
  s.tradeSeq += 1;
  s.trade = { id: s.tradeSeq, from: me.id, give, want, to: targets, responses: {} };
  ev.push({ type: "tradeOffered", trade: structuredClone(s.trade) });
  return null;
}

function respondTrade(s: GameState, me: PlayerState, accept: boolean, ev: GameEvent[]): string | null {
  const t = s.trade;
  if (!t || s.phase.type !== "main") return "no_trade";
  if (me.id === t.from) return "own_trade";
  if (!t.to.includes(me.id)) return "not_a_target";
  if (accept && RESOURCES.some((r) => t.want[r] > me.resources[r])) return "insufficient_resources";
  t.responses[me.id] = accept ? "accept" : "reject";
  ev.push({ type: "tradeResponded", tradeId: t.id, player: me.id, accept });
  return null;
}

function confirmTrade(s: GameState, me: PlayerState, withId: string, ev: GameEvent[]): string | null {
  const t = s.trade;
  if (!t) return "no_trade";
  if (t.responses[withId] !== "accept") return "not_accepted";
  const other = playerById(s, withId)!;
  if (RESOURCES.some((r) => t.give[r] > me.resources[r] || t.want[r] > other.resources[r]))
    return "insufficient_resources";
  for (const r of RESOURCES) {
    me.resources[r] += t.want[r] - t.give[r];
    other.resources[r] += t.give[r] - t.want[r];
  }
  s.trade = null;
  ev.push({ type: "tradeCompleted", from: me.id, to: withId, give: t.give, want: t.want });
  return null;
}

function cancelTrade(s: GameState, ev: GameEvent[]): string | null {
  if (!s.trade) return "no_trade";
  ev.push({ type: "tradeCancelled", tradeId: s.trade.id });
  s.trade = null;
  return null;
}
