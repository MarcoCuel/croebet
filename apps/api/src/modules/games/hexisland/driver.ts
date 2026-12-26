import { randomInt } from "node:crypto";
import type { GameEngineAction, GameView } from "@croebet/shared";
import { ActionSchema, createRng, emptyResources, hexislandOptionsSchema, hexislandViewSchema, RESOURCE_LABELS, RESOURCES, slotSchema, type Action, type Resources } from "@croebet/shared/hexisland";
import type { MatchDriver } from "../../matches/driver.ts";
import { botTradeResponse, chooseBotAction } from "./bot.ts";
import { autoAction, pendingActors } from "./autopilot.ts";
import { applyAction, createGame, handSize, victoryPoints } from "./engine.ts";
import type { GameEvent } from "./events.ts";
import { parseMatch, type HexislandMatch } from "./state.ts";

function decisionFor(state: HexislandMatch, seat: number) {
  if (state.kinds[seat] !== "human" || !pendingActors(state.game).includes(String(seat))) return null;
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
function describe(event: GameEvent, players: HexislandMatch["game"]["players"]): string {
  const name = (id: string) => players[Number(id)]?.name ?? "Jogador";
  switch (event.type) {
    case "diceRolled": return `${name(event.player)} rolou ${event.dice[0]} + ${event.dice[1]}.`;
    case "resourcesProduced": {
      const gainsByPlayer = new Map<string, Resources>();
      for (const { player, resource, amount } of event.gains) {
        const gains = gainsByPlayer.get(player) ?? emptyResources();
        gains[resource] += amount;
        gainsByPlayer.set(player, gains);
      }
      const parts = Array.from(gainsByPlayer, ([player, gains]) => {
        const resources = RESOURCES.filter(resource => gains[resource] > 0)
          .map(resource => `${gains[resource]} de ${RESOURCE_LABELS[resource].toLowerCase()}`);
        return `${name(player)} recebeu ${resources.join(", ")}`;
      });
      if (!parts.length) parts.push("ninguém recebeu recursos");
      if (event.blocked.length) {
        const labels = event.blocked.map(resource => RESOURCE_LABELS[resource].toLowerCase());
        parts.push(`estoque insuficiente no banco para ${labels.join(" e ")}`);
      }
      return `Produção — ${parts.join(" · ")}.`;
    }
    case "discardRequired": return "Começou o descarte obrigatório.";
    case "discarded": return `${name(event.player)} fez o descarte obrigatório.`;
    case "robberMoved": return `${name(event.player)} moveu o ladrão.`;
    case "stolen": return `${name(event.to)} roubou uma carta de ${name(event.from)}.`;
    case "settlementBuilt": return `${name(event.player)} construiu um povoado.`;
    case "cityBuilt": return `${name(event.player)} construiu uma cidade.`;
    case "roadBuilt": return `${name(event.player)} construiu uma estrada.`;
    case "bankTrade": return `${name(event.player)} fez uma troca com o banco.`;
    case "longestRoadChanged": return event.to === null ? "A estrada mais longa ficou sem dono." : `${name(event.to)} tem a estrada mais longa.`;
    case "turnEnded": return `Vez de ${name(event.to)}.`;
    case "devCardBought": return `${name(event.player)} comprou uma carta de desenvolvimento.`;
    case "knightPlayed": return `${name(event.player)} jogou Cavaleiro.`;
    case "roadBuildingPlayed": return `${name(event.player)} jogou Construção de Estradas.`;
    case "yearOfPlentyPlayed": return `${name(event.player)} jogou Invenção.`;
    case "monopolyPlayed": return `${name(event.player)} jogou Monopólio.`;
    case "largestArmyChanged": return event.to === null ? "O maior exército ficou sem dono." : `${name(event.to)} tem o maior exército.`;
    case "tradeOffered": return `${name(event.trade.from)} propôs uma troca.`;
    case "tradeResponded": return `${name(event.player)} ${event.accept ? "aceitou" : "recusou"} a troca.`;
    case "tradeCancelled": return "A proposta de troca foi cancelada.";
    case "tradeCompleted": return `${name(event.from)} e ${name(event.to)} fecharam uma troca.`;
    case "gameWon": return `${name(event.player)} venceu com ${event.points} pontos.`;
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
    return { game, kinds: setup.map(player => player.kind), discardWindow: 0, botMovesInTurn: 0, log: [] } satisfies HexislandMatch;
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
      log: [...state.log, ...result.events.map(event => describe(event, result.state.players))].slice(-30),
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
      const accept = botTradeResponse(botView, rng);
      return accept === null ? null : { type: "hexisland-resolved", seat, move: { type: "respondTrade", accept } };
    }
    const candidate = state.botMovesInTurn >= 45 && game.phase.type === "main" ? null : chooseBotAction(botView, rng);
    const parsed = ActionSchema.safeParse(candidate);
    const move: Action | null = parsed.success && applyAction(game, actor, parsed.data).ok
      ? parsed.data : autoAction(game, actor);
    return move && { type: "hexisland-resolved", seat, move };
  },
  decision(raw) {
    const state = parseMatch(raw);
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
