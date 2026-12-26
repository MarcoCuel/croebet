import { randomInt } from "node:crypto";
import type { GameEngineAction, GameView } from "@croebet/shared";
import { ActionSchema, createRng, emptyResources, hexislandOptionsSchema, hexislandViewSchema, slotSchema, type Action, type HexislandHistoryEvent, type Resources } from "@croebet/shared/hexisland";
import type { MatchDriver } from "../../matches/driver.ts";
import { botTradeResponse, chooseBotAction } from "./bot.ts";
import { autoAction, pendingActors } from "./autopilot.ts";
import { applyAction, createGame, handSize, victoryPoints } from "./engine.ts";
import type { GameEvent } from "./events.ts";
import { parseMatch, type HexislandMatch } from "./state.ts";

function decisionFor(state: HexislandMatch, seat: number) {
  if (state.kinds[seat] !== "human") return null;
  const trade = state.game.trade;
  if (state.game.phase.type === "main" && trade?.to.includes(String(seat)) && !trade.responses[String(seat)])
    return { seat, key: `trade:${trade.id}` };
  if (!pendingActors(state.game).includes(String(seat))) return null;
  const { game, discardWindow } = state;
  const key = game.phase.type === "discard" ? `discard:${discardWindow}`
    : game.phase.type === "setup" ? `setup:${game.phase.index}`
    : `turn:${game.turnNumber}`;
  return { seat, key };
}

function project(state: HexislandMatch, seat: number | null, forBot = false) {
  const { game, kinds, discardWindow, log } = state;
  const viewer = seat !== null && (kinds[seat] === "human" || forBot) ? game.players[seat]?.id ?? null : null;
  return hexislandViewSchema.parse({
    game: "hexisland",
    boardSeed: game.board.seed,
    players: game.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      kind: kinds[index],
      resources: viewer === player.id ? player.resources : null,
      resourceCount: handSize(player),
      devCards: viewer === player.id ? player.devCards : null,
      devCardsNew: viewer === player.id ? player.devCardsNew : null,
      devCardCount: player.devCards.length + player.devCardsNew.length,
      knightsPlayed: player.knightsPlayed,
      publicPoints: victoryPoints(game, player.id, game.phase.type === "finished"),
    })),
    viewer,
    turn: game.turn,
    round: 1 + Math.floor(game.turnNumber / game.players.length),
    phase: game.phase,
    dice: game.dice,
    robberHex: game.robberHex,
    bank: game.bank,
    devDeckCount: game.devDeck.length,
    buildings: game.buildings,
    roads: game.roads,
    longestRoad: game.longestRoad,
    largestArmy: game.largestArmy,
    devCardPlayed: game.devCardPlayed,
    trade: game.trade,
    discardWindow,
    version: game.version,
    decision: viewer === null ? null : decisionFor(state, Number(viewer)),
    winners: game.phase.type === "finished" && game.phase.winner !== null ? [Number(game.phase.winner)] : [],
    log,
  });
}

// Only public information enters the archived history and replay.
function historyEvent(event: GameEvent, game: HexislandMatch["game"]): HexislandHistoryEvent | string {
  const notice = (player: string, text: string): HexislandHistoryEvent => ({ type: "notice", player: Number(player), text });
  switch (event.type) {
    case "diceRolled": return { type: "dice", player: Number(event.player), dice: event.dice };
    case "resourcesProduced": {
      const gains = new Map<number, Resources>();
      for (const { player, resource, amount } of event.gains) {
        const seat = Number(player);
        const resources = gains.get(seat) ?? emptyResources();
        resources[resource] += amount;
        gains.set(seat, resources);
      }
      return { type: "production", gains: Array.from(gains, ([player, resources]) => ({ player, resources })), blocked: event.blocked };
    }
    case "discardRequired": return "Descarte obrigatório.";
    case "discarded": return notice(event.player, "fez o descarte");
    case "robberMoved": return { type: "piece", player: Number(event.player), piece: "robber" };
    case "stolen": return notice(event.to, `roubou uma carta de ${game.players[Number(event.from)]?.name ?? "um jogador"}`);
    case "settlementBuilt": return { type: "piece", player: Number(event.player), piece: "settlement" };
    case "cityBuilt": return { type: "piece", player: Number(event.player), piece: "city" };
    case "roadBuilt": return { type: "piece", player: Number(event.player), piece: "road" };
    case "bankTrade": return { type: "bankTrade", player: Number(event.player), give: event.give, giveCount: event.giveCount, receive: event.receive };
    case "longestRoadChanged": return event.to === null ? "A estrada mais longa ficou sem dono." : notice(event.to, "tem a estrada mais longa");
    case "turnEnded": return { type: "turn", player: Number(event.to), number: game.turnNumber + 1 };
    case "devCardBought": return { type: "card", player: Number(event.player), card: null };
    case "knightPlayed": return { type: "card", player: Number(event.player), card: "knight" };
    case "roadBuildingPlayed": return { type: "card", player: Number(event.player), card: "roadBuilding" };
    case "yearOfPlentyPlayed": return { type: "card", player: Number(event.player), card: "yearOfPlenty" };
    case "monopolyPlayed": return { type: "card", player: Number(event.player), card: "monopoly" };
    case "largestArmyChanged": return event.to === null ? "O maior exército ficou sem dono." : notice(event.to, "tem o maior exército");
    case "tradeOffered": return notice(event.trade.from, "propôs uma troca");
    case "tradeResponded": return notice(event.player, event.accept ? "aceitou a troca" : "recusou a troca");
    case "tradeCancelled": return "Troca cancelada.";
    case "tradeCompleted": return notice(event.from, `trocou com ${game.players[Number(event.to)]?.name ?? "outro jogador"}`);
    case "gameWon": return notice(event.player, `venceu com ${event.points} pontos`);
  }
}

function authorize(state: HexislandMatch, seat: number, action: GameEngineAction) {
  if (action.type !== "hexisland-move" || state.kinds[seat] !== "human") return false;
  const { game } = state;
  const { move, window } = action;
  if (move.type === "discard")
    return game.phase.type === "discard" && window === state.discardWindow && game.phase.pending[String(seat)] !== undefined;
  if (move.type === "respondTrade")
    return game.phase.type === "main" && game.trade !== null && window === game.trade.id &&
      game.trade.to.includes(String(seat)) && game.trade.responses[String(seat)] === undefined;
  return game.phase.type !== "finished" && game.turn === seat;
}

export const hexislandDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  deferredAutomaticMs: 1000,
  snapshotOnly: true,
  create({ setup, options }) {
    hexislandOptionsSchema.parse(options);
    const game = createGame({
      boardSeed: randomInt(0x100000000),
      privateSeed: randomInt(0x100000000),
      players: setup.map((player, seat) => ({ id: slotSchema.parse(String(seat)), name: player.name })),
    });
    return { game, kinds: setup.map(player => player.kind),
      ...(setup.some(player => player.difficulty) ? { difficulties: setup.map(player => player.difficulty ?? null) } : {}), discardWindow: 0, botMovesInTurn: 0, log: [] } satisfies HexislandMatch;
  },
  parse: parseMatch,
  project: state => project(parseMatch(state), null),
  projectFor: (state, seat) => project(parseMatch(state), seat),
  concurrentActions: action => action.type === "hexisland-move" &&
    (action.move.type === "discard" || action.move.type === "respondTrade"),
  authorize: (state, seat, action) => authorize(parseMatch(state), seat, action),
  async prepareCommand(_client, _room, _state, seat, action) {
    if (action.type !== "hexisland-move") throw Error("ILLEGAL_ACTION");
    return { type: "hexisland-resolved", seat, move: action.move };
  },
  apply(raw, action) {
    if (action.type !== "hexisland-resolved") throw Error("ILLEGAL_ACTION");
    const state = parseMatch(raw);
    const result = applyAction(state.game, String(action.seat), action.move);
    if (!result.ok) throw Error("ILLEGAL_ACTION");
    const enteringDiscard = state.game.phase.type !== "discard" && result.state.phase.type === "discard";
    return {
      ...state,
      game: result.state,
      botMovesInTurn: state.game.turnNumber !== result.state.turnNumber ? 0
        : state.botMovesInTurn + Number(state.kinds[action.seat] === "normal" && state.game.phase.type === "main"),
      discardWindow: enteringDiscard ? result.state.version : state.discardWindow,
      log: [...state.log, ...result.events.map(event => historyEvent(event, result.state))].slice(-30),
    };
  },
  automatic(raw) {
    const state = parseMatch(raw);
    const { game, kinds } = state;
    const responder = game.phase.type === "main" ? game.trade?.to.find(id =>
      kinds[Number(id)] === "normal" && game.trade?.responses[id] === undefined) : undefined;
    const actor = responder ?? pendingActors(game).find(id => kinds[Number(id)] === "normal");
    if (actor === undefined) return null;
    const seat = Number(actor);
    const view = project(state, seat, true);
    if (view.viewer === null) return null;
    const botView = { ...view, board: game.board, viewer: view.viewer };
    const rng = createRng(game.board.seed ^ game.version ^ seat);
    if (responder !== undefined) {
      const accept = botTradeResponse(botView, rng, state.difficulties?.[seat] ?? undefined);
      return accept === null ? null : { type: "hexisland-resolved", seat, move: { type: "respondTrade", accept } };
    }
    const candidate = state.botMovesInTurn >= 45 && game.phase.type === "main" ? null : chooseBotAction(botView, rng, state.difficulties?.[seat] ?? undefined);
    const parsed = ActionSchema.safeParse(candidate);
    const move: Action | null = parsed.success && applyAction(game, actor, parsed.data).ok
      ? parsed.data : autoAction(game, actor);
    return move && { type: "hexisland-resolved", seat, move };
  },
  decision(raw) {
    const state = parseMatch(raw);
    const offer = state.game.phase.type === "main" ? state.game.trade : null;
    const waiting = offer?.to.find(id => state.kinds[Number(id)] === "human" && !offer.responses[id]);
    if (waiting !== undefined) return decisionFor(state, Number(waiting));
    for (const id of pendingActors(state.game)) {
      const decision = decisionFor(state, Number(id));
      if (decision) return decision;
    }
    return null;
  },
  decisionFor: (state, seat) => decisionFor(parseMatch(state), seat),
  human: (state, seat) => parseMatch(state).kinds[seat] === "human",
  replace(raw, seat) {
    const state = parseMatch(raw);
    if (state.kinds[seat] !== "human") throw Error("ILLEGAL_ACTION");
    state.kinds[seat] = "normal";
    return state;
  },
  eventAction: () => ({ type: "step" }),
  finished: state => parseMatch(state).game.phase.type === "finished",
  outcome(raw) {
    const { game, kinds } = parseMatch(raw);
    return {
      winners: game.phase.type === "finished" && game.phase.winner !== null ? [Number(game.phase.winner)] : [],
      humanSeats: kinds.flatMap((kind, seat) => kind === "human" ? [seat] : []),
    };
  },
  summarize(view) {
    const state = hexislandViewSchema.parse(view);
    return state.players.map((player, seat) => ({
      name: player.name, score: player.publicPoints, bot: player.kind !== "human", winner: state.winners.includes(seat),
    }));
  },
};
