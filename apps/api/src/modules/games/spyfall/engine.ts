import { randomInt } from "node:crypto";
import {
  spyfallActionSchema, spyfallInfiltrators, spyfallOptionsSchema, spyfallViewSchema,
  signalPlayerSchema, signalProtocolSchema, signalReportSchema, signalSeatSchema, signalVerdictSchema,
  stationSignalSchema, transmissionSchema, type SpyfallAction, type SpyfallView,
} from "@croebet/shared";
import { z } from "zod";
import { shuffleItems } from "../cards.ts";
import type { GameSetup } from "../../matches/driver.ts";

const stateSchema = z.object({
  options: spyfallOptionsSchema,
  stage: spyfallViewSchema.shape.stage,
  round: transmissionSchema,
  deadline: spyfallViewSchema.shape.deadline,
  onlyBots: z.boolean(),
  players: z.array(signalPlayerSchema).min(3).max(12),
  infiltrators: z.array(signalSeatSchema).min(1).max(2),
  protocol: signalProtocolSchema,
  submissions: z.array(spyfallActionSchema).max(12),
  reports: z.array(signalReportSchema).max(3),
  verdict: signalVerdictSchema.nullable(),
}).strict();

type State = z.infer<typeof stateSchema>;
type RandomIndex = (limit: number) => number;
type SignalEngineAction = SpyfallAction | { type: "signal-expire" };

export const parseSpyfall = (value: unknown) => stateSchema.parse(value);

function nextDeadline(state: Pick<State, "onlyBots" | "options">, now: number) {
  return state.onlyBots ? null : now + Number(state.options.phaseSeconds) * 1000;
}

export function createSpyfall(input: GameSetup, rng: RandomIndex = randomInt, now = Date.now()): State {
  const options = spyfallOptionsSchema.parse(input.options);
  const players = input.setup;
  if (players.length < 3 || players.length > (options.mode === "standard" ? 8 : 12)) throw Error("ILLEGAL_ACTION");
  if (input.onlyBots && players.some(player => player.kind === "human")) throw Error("ILLEGAL_ACTION");
  const infiltrators = shuffleItems(players.map((_, seat) => seat), rng)
    .slice(0, spyfallInfiltrators(options.mode, players.length));
  const [first, second, third] = shuffleItems(stationSignalSchema.options, rng);
  const pair = (anchor: typeof first): State["protocol"][number] => {
    const others = stationSignalSchema.options.filter(signal => signal !== anchor);
    const alternative = others[rng(others.length)];
    return rng(2) === 0 ? [anchor, alternative] : [alternative, anchor];
  };
  const onlyBots = !!input.onlyBots;
  return stateSchema.parse({
    options, players, infiltrators, protocol: [pair(first), pair(second), pair(third)],
    round: 1, stage: "signal", submissions: [], reports: [], verdict: null, onlyBots,
    deadline: nextDeadline({ options, onlyBots }, now),
  });
}

function expired(state: State, now: number) {
  return state.deadline !== null && now >= state.deadline;
}

export function legalSignals(state: State, seat: number, now = Date.now()): SpyfallAction[] {
  if (!state.players[seat] || state.stage === "result" || expired(state, now) ||
      state.submissions.some(action => action.seat === seat)) return [];
  if (state.stage === "ballot") {
    return [...state.players.map((_, target) => target).filter(target => seat !== target), null]
      .map(target => ({ type: "signal-vote", seat, target }));
  }
  const used = state.reports.map(report => report.signals[seat]);
  return stationSignalSchema.options
    .filter(signal => !used.includes(signal))
    .map(signal => ({ type: "signal-send", seat, transmission: state.round, signal }));
}

export function canSubmitSignal(state: State, seat: number, action: SpyfallAction, now = Date.now()) {
  return action.seat === seat && legalSignals(state, seat, now).some(choice =>
    choice.type === "signal-send" && action.type === "signal-send"
      ? choice.signal === action.signal && choice.transmission === action.transmission
      : choice.type === "signal-vote" && action.type === "signal-vote" && choice.target === action.target,
  );
}

/** A tied group is detained only if there is room for every member of the group. */
export function detainedSeats(votes: number[], limit: number) {
  const detained: number[] = [];
  const totals = [...new Set(votes.filter(total => total > 0))].sort((a, b) => b - a);
  for (const total of totals) {
    const group = votes.flatMap((count, seat) => count === total ? [seat] : []);
    if (detained.length + group.length > limit) break;
    detained.push(...group);
  }
  return detained;
}

function tallyBallot(state: State): State["verdict"] {
  const votes = state.players.map(() => 0);
  for (const action of state.submissions) {
    if (action.type === "signal-vote" && action.target !== null) votes[action.target]++;
  }
  const detained = detainedSeats(votes, state.infiltrators.length);
  const caught = state.infiltrators.every(seat => detained.includes(seat));
  const delivered = state.reports.filter(report => report.delivered).length;
  const crew = delivered + (caught ? 2 : 0);
  const infiltrators = state.reports.length - delivered + (caught ? 0 : 2);
  const winningFaction = crew > infiltrators ? "crew" : "infiltrators";
  const winners = state.players.flatMap((_, seat) =>
    state.infiltrators.includes(seat) === (winningFaction === "infiltrators") ? [seat] : [],
  );
  return { votes, detained, crew, infiltrators, winningFaction, winners };
}

function closeStage(state: State, now: number): State {
  if (state.stage === "ballot") {
    return { ...state, stage: "result", deadline: null, submissions: [], verdict: tallyBallot(state) };
  }
  const signals = state.players.map((): z.infer<typeof stationSignalSchema> | null => null);
  for (const action of state.submissions) {
    if (action.type === "signal-send") signals[action.seat] = action.signal;
  }
  const accepted = state.protocol[state.round - 1];
  const correct = signals.filter(signal => signal !== null && accepted.includes(signal)).length;
  const delivered = correct >= state.players.length - state.infiltrators.length;
  const report = { transmission: state.round, signals, delivered };
  return {
    ...state, reports: [...state.reports, report], submissions: [], deadline: nextDeadline(state, now),
    stage: state.round === 3 ? "ballot" : "signal",
    round: state.round === 1 ? 2 : 3,
  };
}

export function applySpyfall(state: State, action: SignalEngineAction, now = Date.now()): State {
  if (action.type === "signal-expire") {
    if (state.stage === "result" || !expired(state, now)) throw Error("ILLEGAL_ACTION");
    return closeStage(state, now);
  }
  if (!canSubmitSignal(state, action.seat, action, now)) throw Error("ILLEGAL_ACTION");
  const next = { ...state, submissions: [...state.submissions, action] };
  return next.submissions.length === state.players.length ? closeStage(next, now) : next;
}

export function automaticSignal(state: State, rng: RandomIndex = randomInt, now = Date.now()): SignalEngineAction | null {
  if (state.stage === "result") return null;
  if (expired(state, now)) return { type: "signal-expire" };
  for (const [seat, player] of state.players.entries()) {
    if (player.kind === "human") continue;
    const actions = legalSignals(state, seat, now);
    if (!actions.length) continue;
    const protocol = state.infiltrators.includes(seat) ? null : state.protocol[state.round - 1];
    const preferred = actions.filter(action => action.type === "signal-send" && protocol?.includes(action.signal));
    const choices = preferred.length ? preferred : actions;
    return choices[rng(choices.length)];
  }
  return null;
}

export function projectSpyfall(state: State, seat: number | null, now = Date.now()): SpyfallView {
  const recipient = seat !== null && state.players[seat]?.kind === "human" ? seat : null;
  const faction = recipient !== null && state.infiltrators.includes(recipient) ? "infiltrators" : "crew";
  const activeRecipient = state.stage !== "result" ? recipient : null;
  const legalActions = activeRecipient === null ? [] : legalSignals(state, activeRecipient, now);
  const log = state.reports.map(report => `Transmissão ${report.transmission} ${report.delivered ? "entregue" : "interceptada"}.`).reverse();
  if (state.verdict) {
    const names = state.verdict.detained.map(seat => state.players[seat].name).join(", ");
    log.unshift(names ? `A votação terminou com detenção de ${names}.` : "A votação terminou sem detenções.");
  }
  return {
    game: "spyfall", mode: state.options.mode, phase: state.stage === "result" ? "over" : "playing",
    stage: state.stage, round: state.round, turn: legalActions.length > 0 ? activeRecipient : null,
    deadline: state.deadline, players: state.players,
    submissions: state.submissions.map(action => action.seat).sort((a, b) => a - b),
    reports: state.reports, verdict: state.verdict, log,
    briefing: activeRecipient === null ? null : { faction, protocol: faction === "crew" ? state.protocol : null },
    legalActions,
  };
}
