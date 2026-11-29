import { spyfallActionSchema, spyfallOptionsSchema, spyfallViewSchema, type GameView, type GameEngineAction } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import { applySpyfall, automaticSpyfall, canAct, createSpyfall, decisionSeat, expireSpyfall, parseSpyfall, projectSpyfall } from "./engine.ts";

export const spyfallDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  deferredAutomaticMs: 750,
  snapshotOnly: true,
  create: input => createSpyfall(input.setup, spyfallOptionsSchema.parse(input.options), { onlyBots: input.onlyBots }),
  parse: parseSpyfall,
  project: state => projectSpyfall(parseSpyfall(state), null),
  projectFor: (state, seat) => projectSpyfall(parseSpyfall(state), seat),
  apply: (state, action) => {
    const current = parseSpyfall(state);
    return action.type === "step" ? expireSpyfall(current) : applySpyfall(current, spyfallActionSchema.parse(action));
  },
  authorize: (state, seat, action) => {
    const input = spyfallActionSchema.safeParse(action);
    const current = parseSpyfall(state);
    return input.success && input.data.seat === seat && current.players[seat]?.kind === "human" && canAct(current, input.data, Date.now());
  },
  automatic: state => automaticSpyfall(parseSpyfall(state)),
  decision: state => {
    const current = parseSpyfall(state);
    const seat = decisionSeat(current);
    return seat !== null && current.players[seat]?.kind === "human"
      ? { seat, key: [current.round, current.phase, seat, current.question?.from ?? ""].join(":") }
      : null;
  },
  human: (state, seat) => parseSpyfall(state).players[seat]?.kind === "human",
  replace: (state, seat) => {
    const current = parseSpyfall(state);
    current.players[seat].kind = "normal";
    return current;
  },
  finished: state => parseSpyfall(state).phase === "over",
  eventAction: () => ({ type: "step" }),
  outcome: state => {
    const current = parseSpyfall(state);
    return { winners: current.winners, humanSeats: current.players.flatMap((player, seat) => player.kind === "human" ? [seat] : []) };
  },
  summarize: view => {
    const state = spyfallViewSchema.parse(view);
    return state.players.map((player, seat) => ({ name: player.name, score: player.points, bot: player.kind === "normal", winner: state.winners.includes(seat) }));
  },
};
