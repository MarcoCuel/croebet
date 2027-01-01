import { sextouActionSchema, sextouViewSchema, type GameEngineAction, type GameView } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import {
  applySextou, canPlaySextou, createSextou, isSextouBotDue, isSextouDue, leaveSextou, projectSextou, sextouStateSchema, type SextouState,
} from "./engine.ts";

const stateOf = (raw: unknown) => raw as SextouState;

function decisionFor(raw: unknown, seat: number) {
  const state = stateOf(raw);
  if (state.players[seat]?.kind !== "human") return null;
  const choosing = state.phase === "choose" && !state.players[seat].done;
  const paying = state.phase === "pay" && state.plays[state.active!].seat === seat;
  return choosing || paying ? { seat, key: `${state.phase}:${state.round}:${state.turn}` } : null;
}

export const sextouDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  deferredAutomaticMs: 200,
  concurrentActions: true,
  create: input => createSextou(input),
  parse: value => sextouStateSchema.parse(value),
  project: state => projectSextou(stateOf(state), null),
  projectFor: (state, seat) => projectSextou(stateOf(state), seat),
  authorize(raw, seat, action) {
    const move = sextouActionSchema.safeParse(action);
    return move.success && move.data.seat === seat && canPlaySextou(stateOf(raw), move.data);
  },
  apply: (raw, action) => applySextou(stateOf(raw), action),
  automatic: raw => isSextouDue(stateOf(raw)) ? { type: "sextou-timeout" } : isSextouBotDue(stateOf(raw)) ? { type: "sextou-bot-step" } : null,
  // Marking a card changes nothing in public, so it stays out of the replay.
  transient: action => action.type === "sextou-choose" && !action.confirm,
  decision: raw => stateOf(raw).phase === "pay" ? decisionFor(raw, stateOf(raw).plays[stateOf(raw).active!].seat) : null,
  decisionFor,
  finished: raw => stateOf(raw).phase === "over",
  human: (raw, seat) => stateOf(raw).players[seat]?.kind === "human",
  replace: (raw, seat) => leaveSextou(stateOf(raw), seat),
  eventAction: () => ({ type: "step" }),
  outcome: raw => ({ winners: stateOf(raw).winners,
    humanSeats: stateOf(raw).players.flatMap((player, seat) => player.kind === "human" ? [seat] : []) }),
  summarize(raw) {
    const view = sextouViewSchema.parse(raw);
    // Fewer bills is better, so the score is kept negative for the shared standings.
    return view.players.map((player, seat) => ({ name: player.name, score: player.score ? -player.score : 0, bot: player.kind !== "human",
      winner: view.phase === "over" && view.winners.includes(seat) }));
  },
};
