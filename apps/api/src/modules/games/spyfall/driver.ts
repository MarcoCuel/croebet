import { spyfallActionSchema, spyfallScore, spyfallViewSchema, type GameView, type GameEngineAction } from "@croebet/shared";
import type { MatchDriver } from "../../matches/driver.ts";
import { applySpyfall, automaticSignal, canSubmitSignal, createSpyfall, legalSignals, parseSpyfall, projectSpyfall } from "./engine.ts";

export const spyfallDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  deferredAutomaticMs: 500,
  concurrentActions: true,
  create: input => createSpyfall(input),
  parse: parseSpyfall,
  project: state => projectSpyfall(parseSpyfall(state), null),
  projectFor: (state, seat) => projectSpyfall(parseSpyfall(state), seat),
  apply: (state, action) => applySpyfall(parseSpyfall(state), action.type === "signal-expire" ? action : spyfallActionSchema.parse(action)),
  automatic: state => automaticSignal(parseSpyfall(state)),
  finished: state => parseSpyfall(state).stage === "result",
  authorize: (state, seat, action) => {
    const parsed = spyfallActionSchema.safeParse(action);
    return parsed.success && canSubmitSignal(parseSpyfall(state), seat, parsed.data);
  },
  decision: () => null,
  decisionFor: (value, seat) => {
    const state = parseSpyfall(value);
    if (state.players[seat]?.kind !== "human" || !legalSignals(state, seat).length) return null;
    return { seat, key: `${state.stage}:${state.round}:${seat}` };
  },
  human: (state, seat) => parseSpyfall(state).players[seat]?.kind === "human",
  replace: (state, seat) => {
    const next = parseSpyfall(state);
    if (next.players[seat]?.kind !== "human") throw Error("ILLEGAL_ACTION");
    next.players[seat].kind = "normal";
    return next;
  },
  eventAction: () => ({ type: "step" }),
  outcome: value => {
    const state = parseSpyfall(value);
    return {
      winners: state.verdict?.winners ?? [],
      humanSeats: state.players.flatMap((player, seat) => player.kind === "human" ? [seat] : []),
    };
  },
  summarize: value => {
    const { players, verdict } = spyfallViewSchema.parse(value);
    return players.map((player, seat) => {
      const winner = verdict?.winners.includes(seat) ?? false;
      const score = spyfallScore(verdict, seat);
      return { name: player.name, bot: player.kind !== "human", score, winner };
    });
  },
};
