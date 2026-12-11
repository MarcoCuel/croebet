import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  spyfallLocationCardSchema, spyfallLocationEditorSchema,
  spyfallMaxPlayers, spyfallResultSchema, spyfallSeatSchema, spyfallTableActionSchema, spyfallTableOptionsSchema,
  spyfallTableRulesVersion, spyfallTableViewSchema, type GameEngineAction, type GameView, type SpyfallTableAction,
  type SpyfallTableView,
} from "@croebet/shared";
import type { GameSetup, MatchDriver } from "../../matches/driver.ts";
import { shuffled } from "../social/common.ts";

const schema = z.object({
  players: spyfallTableViewSchema.shape.players,
  location: z.number().int().min(0),
  locationCards: z.array(spyfallLocationCardSchema).min(2),
  roles: spyfallResultSchema.shape.roles,
  duration: z.number().int().positive(),
  remaining: z.number().int().nonnegative(),
  deadline: z.number().int().nullable(),
  status: spyfallTableViewSchema.shape.clock.shape.status,
  ballot: z.object({
    id: z.uuid(), target: spyfallSeatSchema, deadline: z.number().int(), resume: z.boolean(),
    votes: z.array(z.object({ seat: spyfallSeatSchema, yes: z.boolean() })).max(11),
  }).nullable(),
  guessing: z.object({ seat: spyfallSeatSchema, resume: z.boolean() }).strict().optional(),
  accuseAfter: z.number().int(),
  correctAccusers: z.array(spyfallSeatSchema).max(12).optional(),
  result: spyfallResultSchema.pick({ winner: true, reason: true, points: true }).nullable(),
  log: z.array(z.string()),
}).strict().refine(state => state.location < state.locationCards.length);
type State = z.infer<typeof schema>;
const stateOf = (raw: unknown) => raw as State;
const voteMs = 20_000;
const accusationCooldownMs = 10_000;

export function isSpyfallGuessing(raw: unknown) {
  return stateOf(raw).guessing !== undefined;
}

function create(input: GameSetup): State {
  const { mode, minutes } = spyfallTableOptionsSchema.parse(input.options);
  const players = spyfallTableViewSchema.shape.players.parse(input.setup.map(person => ({ ...person, eliminated: false })));
  if (players.length > spyfallMaxPlayers(mode)) throw Error("Quantidade de jogadores inválida.");
  const catalog = spyfallLocationEditorSchema.min(2).parse(input.content);
  // Older releases still require an icon when parsing version-5 snapshots.
  const locationCards = catalog.map(({ id, name, imageUrl }) => ({ id, name, icon: "map-pin" as const, imageUrl }));
  const previous = input.previous && schema.parse(input.previous.state);
  const previousId = previous && previous.locationCards[previous.location].id;
  const candidates = locationCards.flatMap((place, index) => place.id === previousId ? [] : [index]);
  const location = candidates[randomInt(candidates.length)];
  const identities = catalog[location].identities;
  const spies = mode === "investigation-expanded" && players.length >= 6 ? 2 : 1;
  const roles = shuffled(players.map((_, seat) => seat < spies ? null : identities[(seat - spies) % identities.length]));
  const duration = Number(minutes) * 60_000;
  return { players, roles, location, locationCards, duration, remaining: duration, deadline: null, status: "ready",
    ballot: null, accuseAfter: 0, result: null, log: ["Partida iniciada."] };
}

function remaining(state: State, now: number) {
  return state.deadline === null ? state.remaining : Math.max(0, state.deadline - now);
}

function eligible(state: State, target: number) {
  return state.players.filter((player, seat) => !player.eliminated && seat !== target).length;
}

function canPlay(state: State, action: SpyfallTableAction, now: number) {
  if (state.result) return false;
  if (state.guessing) return action.type === "spyfall-guess" && action.seat === state.guessing.seat &&
    action.location < state.locationCards.length;
  if (action.type === "spyfall-guess") return false;
  if (action.type === "spyfall-transfer") return !!state.players[action.target];
  if (action.type === "spyfall-control") {
    if (action.control === "cancel") return state.status !== "running" || remaining(state, now) > 0;
    if (state.ballot) return false;
    if (action.control === "start-timer") return state.status === "ready";
    if (action.control === "resume-timer") return state.status === "paused" && state.remaining > 0;
    return state.status === "running" && remaining(state, now) > 0;
  }
  if (!state.players[action.seat] || state.players[action.seat].eliminated) return false;
  if (action.type === "spyfall-vote") {
    const ballot = state.ballot;
    return !!ballot && ballot.id === action.ballot && now < ballot.deadline && action.seat !== ballot.target &&
      !ballot.votes.some(vote => vote.seat === action.seat);
  }
  if (state.ballot || state.status === "ready" || remaining(state, now) === 0) return false;
  if (action.type === "spyfall-reveal-spy") return state.roles[action.seat] === null;
  return now >= state.accuseAfter && action.seat !== action.target &&
    !!state.players[action.target] && !state.players[action.target].eliminated;
}

function addLog(state: State, message: string): State {
  return { ...state, log: [...state.log, message] };
}

function finish(state: State, winner: NonNullable<State["result"]>["winner"], reason: NonNullable<State["result"]>["reason"], now: number): State {
  const points = state.roles.map((role, seat) => {
    if (winner === "spies" && role === null) return reason === "time" ? 2 : 4;
    if (winner === "agents" && role !== null) return state.correctAccusers?.includes(seat) ? 2 : 1;
    return 0;
  });
  return addLog({ ...state, status: "stopped", remaining: remaining(state, now), deadline: null, ballot: null,
    result: { winner, reason, ...(winner && { points }) } }, reason === "canceled" ? "Partida cancelada." : "Partida encerrada.");
}

function eliminate(state: State, seat: number, now: number) {
  const next = { ...state, players: state.players.map((player, index) => index === seat ? { ...player, eliminated: true } : player) };
  return next.roles.some((role, index) => role === null && !next.players[index].eliminated)
    ? next : finish(next, "agents", "all-spies-out", now);
}

function resolveBallot(state: State, now: number): State {
  const ballot = state.ballot!;
  const count = eligible(state, ballot.target);
  const majority = Math.floor(count / 2) + 1;
  const yes = ballot.votes.filter(vote => vote.yes).length;
  const approved = yes >= majority;
  if (!approved && now < ballot.deadline && yes + count - ballot.votes.length >= majority) return state;
  const target = state.players[ballot.target].name;
  const discovered = approved && state.roles[ballot.target] === null;
  const message = !approved ? `Acusação contra ${target} rejeitada.` :
    discovered ? `${target} foi descoberto como espião.` : `Acusação aprovada. ${target} não era espião.`;
  const next = addLog({ ...state, ballot: null, accuseAfter: now + accusationCooldownMs,
    status: ballot.resume ? "running" : "paused", deadline: ballot.resume ? now + state.remaining : null }, `${message} ${yes} de ${count} votos a favor.`);
  if (approved && !discovered) return finish(next, "spies", "civilian-convicted", now);
  // Opening an accusation always inserts the first vote.
  const accuser = ballot.votes[0]?.seat;
  if (discovered && accuser !== undefined && state.roles[accuser] != null) {
    next.correctAccusers = [...new Set([...(state.correctAccusers ?? []), accuser])];
  }
  const resolved = discovered ? eliminate(next, ballot.target, now) : next;
  return !resolved.result && remaining(resolved, now) === 0 ? finish(resolved, "spies", "time", now) : resolved;
}

export function applySpyfallTable(state: State, action: GameEngineAction, now = Date.now()): State {
  if (action.type === "spyfall-timeout") {
    if (state.ballot && now >= state.ballot.deadline) return resolveBallot(state, now);
    if (state.status === "running" && remaining(state, now) === 0) return finish(state, "spies", "time", now);
    throw Error("ILLEGAL_ACTION");
  }
  const move = spyfallTableActionSchema.parse(action);
  if (!canPlay(state, move, now)) throw Error("ILLEGAL_ACTION");
  switch (move.type) {
    case "spyfall-control":
      if (move.control === "cancel") return finish(state, null, "canceled", now);
      if (move.control === "pause-timer") return addLog({ ...state, status: "paused", remaining: remaining(state, now), deadline: null }, "Cronômetro pausado.");
      return addLog({ ...state, status: "running", deadline: now + state.remaining },
        move.control === "start-timer" ? "Cronômetro iniciado." : "Cronômetro retomado.");
    case "spyfall-accuse":
      return resolveBallot(addLog({
        ...state, remaining: remaining(state, now), status: "paused", deadline: null,
        ballot: { id: randomUUID(), target: move.target, deadline: now + voteMs, resume: state.status === "running",
          votes: [{ seat: move.seat, yes: true }] },
      }, `${state.players[move.seat].name} acusou ${state.players[move.target].name}.`), now);
    case "spyfall-vote":
      return resolveBallot({ ...state, ballot: { ...state.ballot!, votes: [...state.ballot!.votes, { seat: move.seat, yes: move.yes }] } }, now);
    case "spyfall-reveal-spy":
      return addLog({ ...state, remaining: remaining(state, now), status: "paused", deadline: null,
        guessing: { seat: move.seat, resume: state.status === "running" } },
      `${state.players[move.seat].name} se revelou como espião e está tentando adivinhar o local`);
    case "spyfall-guess": {
      const { guessing, ...next } = state;
      if (move.location === state.location)
        return finish(addLog(next, `${state.players[move.seat].name} acertou o local.`), "spies", "correct-guess", now);
      const resolved = eliminate(addLog(next, `${state.players[move.seat].name} errou o local e saiu das ações.`), move.seat, now);
      return !resolved.result && guessing?.resume
        ? { ...resolved, status: "running", deadline: now + resolved.remaining } : resolved;
    }
    case "spyfall-transfer":
      return addLog(state, `${state.players[move.target].name} assumiu como host.`);
  }
}

function project(state: State, seat: number | null): SpyfallTableView {
  const now = Date.now();
  const role = seat === null ? undefined : state.roles[seat];
  const { locationCards } = state;
  const location = locationCards[state.location].name;
  const ballot = state.ballot;
  return {
    game: "spyfall", phase: state.result?.reason === "canceled" ? "canceled" : state.result ? "over" : "playing",
    round: 1, players: state.players, winners: winners(state),
    locations: locationCards.map(place => place.name), locationCards,
    clock: { status: state.status, remaining: remaining(state, now), deadline: state.deadline, duration: state.duration, serverNow: now },
    ballot: ballot ? { id: ballot.id, target: ballot.target, deadline: ballot.deadline, submitted: ballot.votes.length,
      eligible: eligible(state, ballot.target) } : null,
    ...(state.guessing && { guessingSeat: state.guessing.seat }),
    accuseAfter: state.accuseAfter,
    identity: state.result || seat === null || role === undefined ? null : role === null ? { spy: true, seat } : { spy: false, seat, location, role },
    voted: !!ballot?.votes.some(vote => vote.seat === seat),
    reveal: state.result && { location, roles: state.roles, ...state.result },
    log: state.log,
  };
}

function winners(state: State) {
  return state.roles.flatMap((role, seat) => state.result?.winner === (role === null ? "spies" : "agents") ? [seat] : []);
}

export const spyfallTableDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: spyfallTableRulesVersion,
  snapshotOnly: true,
  deferredAutomaticMs: 200,
  concurrentActions: action => action.type === "spyfall-vote",
  create,
  parse: value => schema.parse(value),
  project: state => project(stateOf(state), null),
  projectFor: (state, seat) => project(stateOf(state), seat),
  authorize(raw, seat, action) {
    const move = spyfallTableActionSchema.safeParse(action);
    return move.success && (!("seat" in move.data) || seat === move.data.seat) && canPlay(stateOf(raw), move.data, Date.now());
  },
  apply: (raw, action) => applySpyfallTable(stateOf(raw), action),
  automatic(raw) {
    const state = stateOf(raw);
    const now = Date.now();
    return !state.result && ((state.ballot && now >= state.ballot.deadline) ||
      (state.status === "running" && remaining(state, now) === 0)) ? { type: "spyfall-timeout" } : null;
  },
  decision: () => null,
  finished: state => stateOf(state).result !== null,
  human: (state, seat) => Boolean(stateOf(state).players[seat]),
  replace: () => { throw Error("ILLEGAL_ACTION"); },
  eventAction: () => ({ type: "step" }),
  outcome: raw => ({ winners: winners(stateOf(raw)), humanSeats: stateOf(raw).players.map((_, seat) => seat) }),
  summarize(raw) {
    const view = spyfallTableViewSchema.parse(raw);
    const result = view.reveal;
    return view.players.map((player, seat) => ({ name: player.name, score: result?.points?.[seat] ?? 0, bot: false,
      winner: !!result?.winner && result.winner === (result.roles[seat] === null ? "spies" : "agents"),
    }));
  },
};
