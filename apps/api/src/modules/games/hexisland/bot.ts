import type { BotDifficulty } from "@croebet/shared";
import {
  COSTS, PIECE_LIMITS, RESOURCES, canAfford, emptyResources, legalCityVertices, legalRoadEdges,
  legalSetupRoadEdges, legalSettlementVertices, type ActionInput, type PlayerView, type Resource,
  type Resources, type Rng,
} from "@croebet/shared/hexisland";
import { longestRoadLength } from "./engine.ts";
import { handSize, meOf, netDistances, opponentsOf, pips, production, ratioOf, vertexPips, type BotView } from "./bot-analysis.ts";

interface BotProfile {
  /** Temperatura da escolha entre jogadas (0 = sempre a melhor; alto = quase aleatório). */
  noise: number;
  /** Chance de ignorar a análise e fazer uma jogada legal qualquer. */
  blunder: number;
  /** 0 = povoado inicial aleatório entre os melhores; 1 = só produção (pips); 2 = produção, variedade, portos e expansão. */
  setup: 0 | 1 | 2;
  planRoads: boolean;
  bankTrade: boolean;
  usePorts: boolean;
  devCards: "random" | "basic" | "smart";
  robber: "random" | "basic" | "smart";
  discard: "random" | "smart";
  tradeResponse: "random" | "basic" | "smart";
  /** Persegue Estrada Mais Longa e Maior Exército. */
  racePursuit: boolean;
  /** Fim de jogo: conta pontos ocultos, evita ajudar o líder, bloqueia quem está perto de vencer. */
  endgame: boolean;
}

const legacyProfile: BotProfile = {
  noise: 0, blunder: 0, setup: 2, planRoads: true, bankTrade: true, usePorts: true,
  devCards: "smart", robber: "smart", discard: "smart", tradeResponse: "smart", racePursuit: true, endgame: true,
};

const profiles: Record<BotDifficulty, BotProfile> = {
  easy: {
    noise: 12, blunder: 0.16, setup: 0, planRoads: false, bankTrade: true, usePorts: false,
    devCards: "random", robber: "random", discard: "random", tradeResponse: "random", racePursuit: false, endgame: false,
  },
  medium: {
    noise: 3, blunder: 0.03, setup: 1, planRoads: true, bankTrade: true, usePorts: true,
    devCards: "basic", robber: "basic", discard: "smart", tradeResponse: "basic", racePursuit: false, endgame: false,
  },
  hard: legacyProfile,
};

/* ───────────── contexto ───────────── */

const RES_BASE: Record<Resource, number> = { wood: 1, brick: 1, sheep: 0.85, wheat: 1.15, ore: 1.15 };
type Cost = Partial<Resources>;

interface Ctx {
  v: BotView; id: string; me: PlayerView; res: Resources; p: BotProfile; rng: Rng;
  prod: Resources; others: PlayerView[]; leaderPts: number; hand: number; pts: number;
  pieces: { road: number; settlement: number; city: number };
  legalSpots: Set<string>;
  hexVerts?: Map<string, string[]>;
}

function makeCtx(v: BotView, p: BotProfile, rng: Rng): Ctx {
  const me = meOf(v);
  const mine = Object.values(v.buildings).filter((b) => b.owner === v.viewer);
  const hidden = [...(me.devCards ?? []), ...(me.devCardsNew ?? [])].filter((c) => c === "victoryPoint").length;
  const others = opponentsOf(v);
  const res = me.resources ?? emptyResources();
  return {
    v, id: v.viewer, me, res, p, rng, prod: production(v, v.viewer), others,
    leaderPts: Math.max(0, ...others.map((o) => o.publicPoints)), hand: handSize(res), pts: me.publicPoints + hidden,
    pieces: {
      road: Object.values(v.roads).filter((o) => o === v.viewer).length,
      settlement: mine.filter((b) => b.kind === "settlement").length,
      city: mine.filter((b) => b.kind === "city").length,
    },
    legalSpots: new Set(legalSettlementVertices(v, v.viewer, true)),
  };
}

const weight = (c: Ctx, r: Resource) => RES_BASE[r] * (c.p.setup === 2 && c.prod[r] === 0 ? 1.4 : 1);
const shortfall = (have: Resources, cost: Cost) => RESOURCES.reduce((n, r) => n + Math.max(0, (cost[r] ?? 0) - have[r]), 0);

/** Escolha entre opções com nota: ruído (softmax) e erros ocasionais, conforme a dificuldade. */
function pick<T>(opts: { item: T; score: number }[], c: Ctx): T {
  if (opts.length === 1) return opts[0]!.item;
  if (c.p.blunder > 0 && c.rng.next() < c.p.blunder) return opts[c.rng.int(opts.length)]!.item;
  const max = Math.max(...opts.map((o) => o.score));
  if (c.p.noise <= 0) return opts.find((o) => o.score === max)!.item;
  const w = opts.map((o) => Math.exp((o.score - max) / c.p.noise));
  let r = c.rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < opts.length; i++) { r -= w[i]!; if (r <= 0) return opts[i]!.item; }
  return opts[opts.length - 1]!.item;
}

/* ───────────── valor de um vértice ───────────── */

function twoAway(c: Ctx, vid: string): number {
  const vt = c.v.board.vertices[vid]!;
  const seen = new Set<string>();
  for (const n of vt.neighbors) for (const w of c.v.board.vertices[n]!.neighbors) {
    if (w !== vid && !vt.neighbors.includes(w) && c.legalSpots.has(w)) seen.add(w);
  }
  return seen.size;
}

function vertexScore(c: Ctx, vid: string): number {
  const vt = c.v.board.vertices[vid]!;
  const kinds = new Set<Resource>();
  let s = 0;
  for (const hid of vt.hexes) {
    const h = c.v.board.hexes[hid]!;
    if (h.terrain === "desert") continue;
    s += pips(h.token) * (c.p.setup === 2 ? weight(c, h.terrain) : 1);
    kinds.add(h.terrain);
  }
  if (c.p.setup < 2) return s;
  for (const r of kinds) if (c.prod[r] === 0) s += 2.2; // variedade: recurso que ainda não produzo
  if (vt.port) {
    if (vt.port === "any") s += 1.2;
    else s += 0.5 + 0.25 * (c.prod[vt.port] + vertexPips(c.v, vid)[vt.port]);
  }
  s += 0.45 * twoAway(c, vid); // espaço para crescer
  if (vt.hexes.includes(c.v.robberHex)) s -= 1.5;
  return s;
}

/** Profissional: também valoriza tirar do rival o vértice que ele alcança logo. */
function denial(c: Ctx, vid: string): number {
  if (!c.p.endgame) return 0;
  const raw = Object.values(vertexPips(c.v, vid)).reduce((a, b) => a + b, 0);
  const reachable = c.others.some((o) => (netDistances(c.v, o.id).get(vid) ?? 9) <= 1);
  return reachable ? 0.18 * raw : 0;
}

/* ───────────── preparação ───────────── */

function chooseSettlementSpot(c: Ctx, spots: string[]): string {
  if (c.p.setup === 0) {
    const top = [...spots].sort((a, b) => vertexScore(c, b) - vertexScore(c, a)).slice(0, 10);
    return top[c.rng.int(top.length)]!;
  }
  return pick(spots.map((vid) => ({ item: vid, score: vertexScore(c, vid) + denial(c, vid) })), c);
}

function chooseSetupRoad(c: Ctx, vertex: string): string {
  const edges = legalSetupRoadEdges(c.v, vertex);
  if (c.p.setup === 0) return edges[c.rng.int(edges.length)]!;
  // a estrada que aponta para o melhor lugar do próximo povoado
  const score = (eid: string) => {
    const e = c.v.board.edges[eid]!;
    const far = e.vertices[0] === vertex ? e.vertices[1] : e.vertices[0];
    let best = 0;
    for (const w of c.v.board.vertices[far]!.neighbors) {
      if (w === vertex || !c.legalSpots.has(w) || c.v.board.vertices[vertex]!.neighbors.includes(w)) continue;
      best = Math.max(best, vertexScore(c, w));
    }
    return best;
  };
  return pick(edges.map((e) => ({ item: e, score: score(e) })), c);
}

/* ───────────── estradas ───────────── */

function topSpots(c: Ctx, limit: number) {
  return [...c.legalSpots]
    .map((vid) => ({ vid, score: vertexScore(c, vid) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Quanto uma estrada aproxima o jogador dos melhores lugares de povoado (e se encurta a Estrada Mais Longa). */
function roadValue(c: Ctx, eid: string, spots: { vid: string; score: number }[], before: Map<string, number>, lenBefore: number): number {
  const e = c.v.board.edges[eid]!;
  let value = 0;
  if (c.p.planRoads) {
    const mine = new Set(netDistances(c.v, c.id).keys());
    const far = mine.has(e.vertices[0]) && !mine.has(e.vertices[1]) ? e.vertices[1] : mine.has(e.vertices[1]) && !mine.has(e.vertices[0]) ? e.vertices[0] : e.vertices[1];
    const after = netDistances(c.v, c.id, [far]);
    for (const t of spots) {
      const d0 = before.get(t.vid), d1 = after.get(t.vid);
      if (d0 === undefined || d1 === undefined || d1 >= d0 || d0 === 0) continue;
      value += ((d0 - d1) * t.score * 3) / (2 + d1);
      if (d1 === 0) value += 15; // agora dá para construir lá
    }
  }
  if (c.p.racePursuit) {
    const lenAfter = longestRoadLength({ ...c.v, roads: { ...c.v.roads, [eid]: c.id } }, c.id);
    if (lenAfter > lenBefore) {
      value += 8 + (lenAfter >= 4 ? 6 : 0);
      if (lenAfter >= 5 && lenAfter > c.v.longestRoad.length && c.v.longestRoad.owner !== c.id) value += 55;
    }
  }
  return value;
}

function chooseRoad(c: Ctx, edges: string[], free: boolean): string {
  if (!c.p.planRoads && !c.p.racePursuit) return edges[c.rng.int(edges.length)]!;
  const spots = topSpots(c, 5);
  const before = netDistances(c.v, c.id);
  const lenBefore = longestRoadLength(c.v, c.id);
  return pick(edges.map((e) => ({ item: e, score: roadValue(c, e, spots, before, lenBefore) + (free ? 0 : 0) })), c);
}

/* ───────────── objetivo, descarte e trocas ───────────── */

/** O que o bot está juntando agora: cidade, povoado ou carta. */
function targetCost(c: Ctx): Cost {
  if (c.pieces.settlement > 0 && c.pieces.city < PIECE_LIMITS.city && legalCityVertices(c.v, c.id).length > 0) return COSTS.city;
  const dist = netDistances(c.v, c.id);
  if (c.pieces.settlement < PIECE_LIMITS.settlement && [...c.legalSpots].some((s) => (dist.get(s) ?? 9) <= 1)) return COSTS.settlement;
  return COSTS.devCard;
}

function discardChoice(c: Ctx, need: number): Resources {
  const out = emptyResources();
  const left = { ...c.res };
  if (c.p.discard === "random") {
    const hand = RESOURCES.flatMap((r) => Array<Resource>(left[r]).fill(r));
    for (let i = 0; i < need; i++) out[hand.splice(c.rng.int(hand.length), 1)[0]!] += 1;
    return out;
  }
  const keep = targetCost(c);
  for (let i = 0; i < need; i++) {
    // descarta o que sobra além do objetivo, começando pelo que menos vale
    const r = [...RESOURCES].sort((a, b) => (left[b] - (keep[b] ?? 0)) - (left[a] - (keep[a] ?? 0)) || weight(c, a) - weight(c, b))[0]!;
    const pickR = left[r] > 0 ? r : RESOURCES.find((k) => left[k] > 0)!;
    left[pickR] -= 1;
    out[pickR] += 1;
  }
  return out;
}

/** Valor de uma mão para o objetivo atual: o que falta pesa mais que o que sobra. */
function handValue(c: Ctx, res: Resources): number {
  const need = targetCost(c);
  return RESOURCES.reduce((s, r) => s + weight(c, r) * (Math.min(res[r], need[r] ?? 0) * 3 + Math.max(0, res[r] - (need[r] ?? 0)) * 0.6), 0);
}

/** Responde a uma oferta de troca feita a este bot (null se não há oferta pendente para ele). */
export function botTradeResponse(v: BotView, rng: Rng, difficulty?: BotDifficulty): boolean | null {
  const t = v.trade;
  const id = v.viewer;
  if (!t || t.from === id || !t.to.includes(id) || t.responses[id] !== undefined) return null;
  const c = makeCtx(v, difficulty ? profiles[difficulty] : legacyProfile, rng);
  const can = RESOURCES.every((r) => c.res[r] >= t.want[r]);
  if (!can) return false;
  if (c.p.tradeResponse === "random") return rng.next() < 0.4;
  const after = { ...c.res };
  for (const r of RESOURCES) after[r] += t.give[r] - t.want[r];
  const gain = handValue(c, after) - handValue(c, c.res);
  const from = v.players.find((p) => p.id === t.from)!;
  if (c.p.tradeResponse === "basic") return gain > 0;
  // bom/profissional: não ajuda quem está perto de vencer
  if (from.publicPoints >= 8 || (c.p.endgame && from.publicPoints >= c.leaderPts && from.publicPoints >= 7)) return false;
  return gain >= (c.p.endgame ? 1 : 0.5);
}

/* ───────────── ladrão e roubo ───────────── */

function hexVertices(c: Ctx): Map<string, string[]> {
  if (!c.hexVerts) {
    const m = new Map<string, string[]>();
    for (const vt of Object.values(c.v.board.vertices)) for (const h of vt.hexes) m.set(h, [...(m.get(h) ?? []), vt.id]);
    c.hexVerts = m;
  }
  return c.hexVerts;
}

function robberHex(c: Ctx): string {
  const hexes = Object.values(c.v.board.hexes).filter((h) => h.id !== c.v.robberHex);
  const verts = hexVertices(c);
  const mineHere = (hid: string) => verts.get(hid)!.some((vid) => c.v.buildings[vid]?.owner === c.id);
  if (c.p.robber === "random") {
    const safe = hexes.filter((h) => !mineHere(h.id));
    const pool = safe.length > 0 && c.rng.next() < 0.6 ? safe : hexes;
    return pool[c.rng.int(pool.length)]!.id;
  }
  const smart = c.p.robber === "smart";
  const score = (hid: string) => {
    const h = c.v.board.hexes[hid]!;
    let s = 0;
    for (const vid of verts.get(hid)!) {
      const b = c.v.buildings[vid];
      if (!b) continue;
      const w = pips(h.token) * (b.kind === "city" ? 2 : 1);
      if (b.owner === c.id) { s -= w * 1.6; continue; }
      const opp = c.others.find((o) => o.id === b.owner)!;
      s += smart ? w * (1 + 0.18 * opp.publicPoints) * (c.p.endgame && opp.publicPoints >= c.leaderPts ? 1.6 : 1) : w;
    }
    return s;
  };
  return pick(hexes.map((h) => ({ item: h.id, score: score(h.id) })), c);
}

function stealVictim(c: Ctx, candidates: string[]): string {
  if (c.p.robber === "random") return candidates[c.rng.int(candidates.length)]!;
  const key = (id: string) => { const o = c.others.find((x) => x.id === id)!; return o.publicPoints * 10 + o.resourceCount; };
  return [...candidates].sort((a, b) => key(b) - key(a))[0]!;
}

/* ───────────── fase principal ───────────── */

interface Cand { a: ActionInput; u: number }

/** Estimativa (só com informação pública) de quanto cada recurso os rivais têm. */
function opponentSupply(c: Ctx): Resources {
  const est = emptyResources();
  for (const o of c.others) {
    const prod = production(c.v, o.id);
    const total = RESOURCES.reduce((n, r) => n + prod[r], 0) || 1;
    for (const r of RESOURCES) est[r] += o.resourceCount * (prod[r] / total);
  }
  return est;
}

function devCardCandidates(c: Ctx, out: Cand[]) {
  const cards = c.me.devCards ?? [];
  if (cards.length === 0 || c.v.devCardPlayed) return;
  const mode = c.p.devCards;
  if (cards.includes("knight")) out.push({ a: { type: "playKnight" }, u: knightValue(c) });
  if (cards.includes("monopoly")) {
    const est = opponentSupply(c);
    const r = [...RESOURCES].sort((a, b) => est[b] - est[a])[0]!;
    out.push({ a: { type: "playMonopoly", resource: r }, u: mode === "random" ? 35 : est[r] >= 4 ? 88 : 2 }); // sem o que tomar, guarda a carta
  }
  if (cards.includes("yearOfPlenty")) {
    // só pares que o banco consegue entregar (dois iguais exigem 2 em estoque)
    const pairs: [Resource, Resource][] = [];
    for (const a of RESOURCES) for (const b of RESOURCES) if (c.v.bank[a] >= (a === b ? 2 : 1) && c.v.bank[b] >= 1) pairs.push([a, b]);
    if (pairs.length > 0) {
      let best: { pair: [Resource, Resource]; u: number } | null = null;
      for (const [a, b] of pairs) {
        const after = { ...c.res }; after[a] += 1; after[b] += 1;
        for (const [cost, u] of [[COSTS.city, 96], [COSTS.settlement, 94], [COSTS.devCard, 50]] as [Cost, number][]) {
          if (canAfford(after, cost) && !canAfford(c.res, cost) && (!best || u > best.u)) best = { pair: [a, b], u };
        }
      }
      // sem plano imediato: escolhe os dois recursos mais valiosos disponíveis (e a carta fica de reserva)
      const fallback = [...pairs].sort((x, y) => weight(c, y[0]) + weight(c, y[1]) - weight(c, x[0]) - weight(c, x[1]))[0]!;
      out.push(best ? { a: { type: "playYearOfPlenty", resources: best.pair }, u: mode === "random" ? 35 : best.u }
        : { a: { type: "playYearOfPlenty", resources: fallback }, u: mode === "random" ? 35 : 2 }); // sem plano, guarda a carta
    }
  }
  if (cards.includes("roadBuilding") && legalRoadEdges(c.v, c.id).length >= 1 && c.pieces.road < PIECE_LIMITS.road - 1) {
    out.push({ a: { type: "playRoadBuilding" }, u: mode === "random" ? 35 : mode === "smart" && c.p.planRoads ? 55 : 24 });
  }
}

function knightValue(c: Ctx): number {
  if (c.p.devCards === "random") return 38;
  const verts = hexVertices(c).get(c.v.robberHex) ?? [];
  const blocked = verts.reduce((s, vid) => {
    const b = c.v.buildings[vid];
    return b && b.owner === c.id ? s + pips(c.v.board.hexes[c.v.robberHex]!.token) * (b.kind === "city" ? 2 : 1) : s;
  }, 0);
  const knights = c.me.knightsPlayed + 1;
  const holder = c.v.largestArmy;
  const takesArmy = knights >= 3 && knights > holder.size && holder.owner !== c.id;
  if (blocked >= 5) return 110;
  if (c.p.racePursuit && takesArmy) return 105;
  if (c.p.devCards === "smart" && knights >= 2 && c.p.racePursuit) return 62;
  return 38;
}

function bankTradeCandidates(c: Ctx, out: Cand[]) {
  if (!c.p.bankTrade) return;
  const targets: [Cost, number, boolean][] = [
    [COSTS.city, 98, c.pieces.settlement > 0 && c.pieces.city < PIECE_LIMITS.city],
    [COSTS.settlement, 95, c.pieces.settlement < PIECE_LIMITS.settlement && legalSettlementVertices(c.v, c.id).length > 0],
    [COSTS.devCard, 55, c.v.devDeckCount > 0],
  ];
  for (const [cost, u, feasible] of targets) {
    if (!feasible || canAfford(c.res, cost)) continue;
    const missing = RESOURCES.filter((r) => c.res[r] < (cost[r] ?? 0));
    if (missing.length === 0) continue;
    for (const s of missing) for (const r of RESOURCES) {
      if (r === s) continue;
      const ratio = ratioOf(c.v, c.id, r, c.p.usePorts);
      const surplus = c.res[r] - (cost[r] ?? 0);
      if (surplus < ratio || c.v.bank[s] < 1) continue;
      const after = { ...c.res }; after[r] -= ratio; after[s] += 1;
      const done = canAfford(after, cost);
      out.push({ a: { type: "bankTrade", give: r, receive: s }, u: (done ? u - 6 : u - 40) + (c.hand >= 8 ? 8 : 0) });
    }
    if (out.some((x) => x.a.type === "bankTrade")) return; // um objetivo de cada vez
  }
}

function mainCandidates(c: Ctx): Cand[] {
  const out: Cand[] = [];
  const v = c.v;
  const endgameBoost = c.p.endgame && c.pts >= 8 ? 20 : 0;
  const noisy = c.p.setup === 0;

  if (canAfford(c.res, COSTS.city) && c.pieces.city < PIECE_LIMITS.city)
    for (const vid of legalCityVertices(v, c.id)) {
      const gain = noisy ? c.rng.int(8) : Object.entries(vertexPips(v, vid)).reduce((s, [r, n]) => s + n * weight(c, r as Resource), 0);
      out.push({ a: { type: "buildCity", vertex: vid }, u: 100 + gain + endgameBoost });
    }
  if (canAfford(c.res, COSTS.settlement) && c.pieces.settlement < PIECE_LIMITS.settlement)
    for (const vid of legalSettlementVertices(v, c.id)) {
      const s = noisy ? c.rng.int(12) : vertexScore(c, vid) + denial(c, vid);
      out.push({ a: { type: "buildSettlement", vertex: vid }, u: 92 + s + endgameBoost });
    }
  if (canAfford(c.res, COSTS.devCard) && v.devDeckCount > 0) {
    let u = 40 + (c.hand >= 8 ? 20 : 0) + (c.p.endgame && c.pts >= 8 ? 35 : 0);
    // não gasta o que falta para uma cidade/povoado quase pronto
    for (const goal of [COSTS.city, COSTS.settlement]) {
      const after = { ...c.res }; for (const r of RESOURCES) after[r] -= COSTS.devCard[r as keyof typeof COSTS.devCard] ?? 0;
      if (c.p.planRoads && shortfall(c.res, goal) <= 2 && shortfall(after, goal) > shortfall(c.res, goal)) u -= 30;
    }
    out.push({ a: { type: "buyDevCard" }, u });
  }
  if (canAfford(c.res, COSTS.road) && c.pieces.road < PIECE_LIMITS.road) {
    const edges = legalRoadEdges(v, c.id);
    if (edges.length > 0) {
      const spots = topSpots(c, 5);
      const before = netDistances(v, c.id);
      const lenBefore = longestRoadLength(v, c.id);
      for (const eid of edges) {
        const val = c.p.planRoads || c.p.racePursuit ? roadValue(c, eid, spots, before, lenBefore) : 0;
        const u = !c.p.planRoads && !c.p.racePursuit ? 28 : val > 0 ? 38 + Math.min(val, 55) : c.hand >= 8 ? 26 : -1;
        out.push({ a: { type: "buildRoad", edge: eid }, u });
      }
    }
  }
  bankTradeCandidates(c, out);
  devCardCandidates(c, out);
  out.push({ a: { type: "endTurn" }, u: 5 });
  return out;
}

/* ───────────── ponto de entrada ───────────── */

/**
 * A jogada de um bot. Usa só a visão do jogador (`BotView`): não enxerga a mão dos outros nem o baralho.
 * Devolve null quando não é a vez dele (e não há descarte pendente).
 */
export function chooseBotAction(v: BotView, rng: Rng, difficulty?: BotDifficulty): ActionInput | null {
  const p = difficulty ? profiles[difficulty] : legacyProfile;
  const c = makeCtx(v, p, rng);
  const ph = v.phase;
  const myTurn = v.players[v.turn]?.id === v.viewer;

  if (ph.type === "discard") return ph.pending[v.viewer] !== undefined ? { type: "discard", resources: discardChoice(c, ph.pending[v.viewer]!) } : null;
  if (!myTurn || ph.type === "finished") return null;

  switch (ph.type) {
    case "setup":
      return ph.step === "settlement"
        ? { type: "buildSettlement", vertex: chooseSettlementSpot(c, [...c.legalSpots]) }
        : { type: "buildRoad", edge: chooseSetupRoad(c, ph.lastSettlement!) };
    case "roll": {
      const cards = c.me.devCards ?? [];
      if (cards.includes("knight") && !v.devCardPlayed && p.devCards !== "random" && knightValue(c) >= 105) return { type: "playKnight" };
      return { type: "rollDice" };
    }
    case "moveRobber": return { type: "moveRobber", hex: robberHex(c) };
    case "steal": return { type: "steal", victim: stealVictim(c, ph.candidates) };
    case "roadBuilding": return { type: "buildRoad", edge: chooseRoad(c, legalRoadEdges(v, c.id), true) };
    case "main": {
      // jogada pior que simplesmente encerrar o turno (utilidade 5) nem entra na disputa
      const cands = mainCandidates(c).filter((x) => x.u >= 5);
      return pick(cands.map((x) => ({ item: x.a, score: x.u })), c);
    }
  }
}
