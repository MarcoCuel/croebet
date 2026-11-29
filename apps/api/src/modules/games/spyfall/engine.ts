import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  spyfallLogSchema, spyfallOptionsSchema, spyfallPhaseSchema, spyfallPlayerSchema,
  spyfallQuestionSchema, spyfallReasonSchema, spyfallSeatSchema,
  type SpyfallAction, type SpyfallOptions, type SpyfallView,
} from "@croebet/shared";
import { shuffleItems } from "../cards.ts";
import { locationPack, locationCard } from "./locations.ts";

const seat = spyfallSeatSchema;
const timestamp = z.number().int().nonnegative();
const choices = z.array(seat);
const guess = z.object({ seat, locationId: z.string().nullable() }).strict();
const vote = z.object({
  suspect: seat,
  by: seat.nullable(),
  final: z.boolean(),
  ballots: z.array(z.object({ seat, approve: z.boolean() }).strict()),
}).strict();

const stateSchema = z.object({
  options: spyfallOptionsSchema,
  onlyBots: z.boolean(),
  answers: z.number().int().nonnegative(),
  players: z.array(spyfallPlayerSchema).min(3).max(12),
  round: z.number().int().positive(),
  phase: spyfallPhaseSchema,
  deadline: timestamp.nullable(),
  dealer: seat,
  turn: seat,
  previousQuestioner: seat.nullable(),
  question: spyfallQuestionSchema.nullable(),
  locationId: z.string(),
  usedLocations: z.array(z.string()),
  spies: choices.min(1).max(2),
  roles: z.array(z.string().nullable()),
  usedAccusations: choices,
  firstAccusers: z.array(seat.nullable()),
  finalIndex: z.number().int().nonnegative(),
  discussionRemaining: timestamp,
  vote: vote.nullable(),
  guessOrder: choices,
  guesses: z.array(guess),
  result: z.object({ reason: spyfallReasonSchema, points: z.array(z.number().int().nonnegative()) }).strict().nullable(),
  winners: choices,
  log: z.array(spyfallLogSchema).max(200),
}).strict();

type State = z.infer<typeof stateSchema>;
type Setup = Pick<State["players"][number], "name" | "kind">;
type RandomIndex = (length: number) => number;
const ballotMs = 45_000;
const finalDiscussionMs = 30_000;
const summaryMs = 15_000;

export function parseSpyfall(value: unknown): State {
  return stateSchema.parse(value);
}

export function spyCountFor(options: SpyfallOptions, count: number): 1 | 2 {
  if (options.mode === "spyfall1") return 1;
  return count === 12 || options.spyCount === "two" || (options.spyCount === "auto" && count >= 9) ? 2 : 1;
}

function roundMs(options: SpyfallOptions, count: number) {
  const recommended = options.mode === "spyfall1" ? 8 : Math.max(6, Math.ceil(count / 2) + 4);
  return (options.minutes === "auto" ? recommended : Number(options.minutes)) * 60_000;
}

function append(state: State, text: string, seat: number | null = null) {
  state.log.push({ text, seat });
  if (state.log.length > 200) state.log.shift();
}

function seats(state: State) {
  return state.players.map((_, index) => index);
}

function findLocation(state: State, id: string) {
  return locationPack(state.options).find(location => location.id === id);
}

/** Per-player role assignment adapted from Tanner Krewson's game/Game.js (MIT). */
function deal(state: State, now: number, random: RandomIndex) {
  const available = locationPack(state.options).filter(location => !state.usedLocations.includes(location.id));
  const location = available[random(available.length)];
  const spies = shuffleItems(seats(state), random).slice(0, spyCountFor(state.options, state.players.length));
  const roles = shuffleItems(state.options.pack === "classic" ? [...location.roles, ...location.roles] : location.roles, random);
  state.locationId = location.id;
  state.usedLocations.push(location.id);
  state.spies = spies;
  state.roles = state.players.map((_, index) => spies.includes(index) ? null : roles.pop()!);
  state.phase = "playing";
  state.answers = 0;
  state.deadline = now + roundMs(state.options, state.players.length);
  state.turn = state.dealer;
  state.previousQuestioner = null;
  state.question = null;
  state.usedAccusations = [];
  state.firstAccusers = state.players.map(() => null);
  state.finalIndex = 0;
  state.discussionRemaining = 0;
  state.vote = null;
  state.guessOrder = [];
  state.guesses = [];
  state.result = null;
  append(state, "Começou a rodada " + state.round + ".");
}

export function createSpyfall(
  setup: Setup[],
  options: SpyfallOptions,
  { now = Date.now(), random = randomInt, onlyBots = false }: { now?: number; random?: RandomIndex; onlyBots?: boolean } = {},
): State {
  options = spyfallOptionsSchema.parse(options);
  const maxPlayers = options.mode === "spyfall1" ? 8 : 12;
  if (setup.length < 3 || setup.length > maxPlayers) throw Error("Quantidade inválida de jogadores.");
  const dealer = random(setup.length);
  const state: State = {
    options, onlyBots, answers: 0,
    players: setup.map(player => ({ ...player, points: 0 })),
    round: 1, phase: "playing", deadline: null, dealer, turn: dealer,
    previousQuestioner: null, question: null, locationId: "", usedLocations: [],
    spies: [], roles: [], usedAccusations: [], firstAccusers: [], finalIndex: 0,
    discussionRemaining: 0, vote: null, guessOrder: [], guesses: [], result: null,
    winners: [], log: [],
  };
  deal(state, now, random);
  return state;
}

function finalSeat(state: State) {
  return (state.dealer + state.finalIndex) % state.players.length;
}

function requiredVotes(state: State) {
  return state.players.length - state.spies.length;
}

function targetsForQuestion(state: State) {
  return seats(state).filter(target => target !== state.turn && target !== state.previousQuestioner);
}

type ActionType = SpyfallAction["type"];

function availableActions(state: State, seat: number): ActionType[] {
  switch (state.phase) {
    case "playing": {
      const actions: ActionType[] = [];
      if (state.turn === seat) actions.push(state.question ? "spyfall-answer" : "spyfall-ask");
      if (!state.usedAccusations.includes(seat)) actions.push("spyfall-accuse");
      if (state.spies.includes(seat)) actions.push("spyfall-reveal");
      return actions;
    }
    case "discussion":
      return ["spyfall-discuss"];
    case "nomination":
      return finalSeat(state) === seat ? ["spyfall-accuse", "spyfall-pass"] : [];
    case "vote":
      return state.vote && state.vote.suspect !== seat && !state.vote.ballots.some(ballot => ballot.seat === seat)
        ? ["spyfall-vote"] : [];
    case "guess":
      return state.guessOrder[state.guesses.length] === seat ? ["spyfall-guess"] : [];
    default:
      return [];
  }
}

export function canAct(state: State, action: SpyfallAction, now: number) {
  if (!state.players[action.seat] || state.deadline === null || now >= state.deadline ||
    !availableActions(state, action.seat).includes(action.type)) return false;
  switch (action.type) {
    case "spyfall-ask": return targetsForQuestion(state).includes(action.target);
    case "spyfall-accuse": return Boolean(state.players[action.target]) && action.seat !== action.target;
    case "spyfall-guess": return Boolean(findLocation(state, action.locationId));
    default: return true;
  }
}

function score(state: State, reason: NonNullable<State["result"]>["reason"], now: number) {
  const vote = state.vote;
  const caught = reason === "spy-accused" ? vote?.suspect : undefined;
  const knownSpiesCaughtEarly = state.options.knownSpies && state.spies.length === 2 && caught !== undefined && !vote?.final;
  const accuser = caught === undefined ? null : state.options.mode === "spyfall2"
    ? state.firstAccusers[caught]
    : vote?.by;
  const spyVictory = reason === "uncaught" || reason === "civilian-accused" || reason === "correct-guess";

  const points = state.players.map((player, index) => {
    const spy = state.spies.includes(index);
    let delta = 0;
    if (spyVictory && spy) {
      delta = 2;
      if (reason === "civilian-accused" || state.guesses.some(entry => entry.seat === index && entry.locationId === state.locationId)) delta += 2;
    }
    if (!spyVictory && (!spy || (caught !== undefined && caught !== index && !knownSpiesCaughtEarly))) {
      delta = index === accuser ? 2 : 1;
    }
    player.points += delta;
    return delta;
  });

  state.result = { reason, points };
  state.vote = null;
  state.question = null;
  const messages = {
    "uncaught": "A votação final terminou sem condenação.",
    "spy-accused": "A votação descobriu um espião.",
    "civilian-accused": "A votação condenou um civil.",
    "correct-guess": "Um espião acertou o local.",
    "wrong-guess": "Nenhum espião acertou o local.",
  };
  append(state, messages[reason]);
  if (state.round < Number(state.options.rounds)) {
    state.phase = "summary";
    state.deadline = now + summaryMs;
    return;
  }
  const highest = Math.max(...state.players.map(player => player.points));
  state.winners = seats(state).filter(index => state.players[index].points === highest);
  state.phase = "over";
  state.deadline = null;
}

function finishGuess(state: State, locationId: string | null, now: number) {
  state.guesses.push({ seat: state.guessOrder[state.guesses.length], locationId });
  if (state.guesses.length === state.guessOrder.length) {
    score(state, state.guesses.some(value => value.locationId === state.locationId) ? "correct-guess" : "wrong-guess", now);
    return;
  }
  state.deadline = now + ballotMs;
  append(state, "O segundo espião pode fazer seu palpite.");
}

function openVote(state: State, suspect: number, by: number | null, final: boolean, now: number) {
  state.phase = "vote";
  state.deadline = now + ballotMs;
  state.vote = { suspect, by, final, ballots: by === null ? [] : [{ seat: by, approve: true }] };
  if (by !== null) {
    state.firstAccusers[suspect] ??= by;
    append(state, "Acusação contra " + state.players[suspect].name + ".", by);
  } else {
    append(state, "Votação final sobre " + state.players[suspect].name + ".");
  }
  if (state.vote.ballots.length === state.players.length - 1) finishVote(state, now);
}

function continueFinal(state: State, now: number) {
  if (state.finalIndex === state.players.length) {
    score(state, "uncaught", now);
  } else if (state.options.mode === "spyfall2") {
    openVote(state, finalSeat(state), null, true, now);
  } else {
    state.phase = "nomination";
    state.deadline = now + ballotMs;
  }
}

function finishVote(state: State, now: number) {
  const vote = state.vote!;
  const votesFor = vote.ballots.filter(ballot => ballot.approve).length;
  if (votesFor >= requiredVotes(state)) {
    score(state, state.spies.includes(vote.suspect) ? "spy-accused" : "civilian-accused", now);
    return;
  }
  state.vote = null;
  append(state, "A acusação não atingiu o mínimo de votos.");
  if (vote.final) {
    state.finalIndex++;
    continueFinal(state, now);
  } else {
    state.phase = "playing";
    state.deadline = now + state.discussionRemaining;
  }
}

export function applySpyfall(state: State, action: SpyfallAction, now = Date.now()): State {
  if (!canAct(state, action, now)) throw Error("ILLEGAL_ACTION");
  const next = structuredClone(state);
  switch (action.type) {
    case "spyfall-ask":
      next.question = { from: action.seat, to: action.target, text: action.text };
      next.turn = action.target;
      append(next, "Para " + next.players[action.target].name + " — " + action.text, action.seat);
      break;
    case "spyfall-answer":
      next.answers++;
      next.previousQuestioner = next.question!.from;
      next.question = null;
      append(next, action.text, action.seat);
      break;
    case "spyfall-accuse": {
      const final = next.phase === "nomination";
      if (!final) {
        next.discussionRemaining = next.deadline! - now;
        next.usedAccusations.push(action.seat);
      }
      openVote(next, action.target, action.seat, final, now);
      break;
    }
    case "spyfall-discuss":
      append(next, action.text, action.seat);
      break;
    case "spyfall-pass":
      next.finalIndex++;
      continueFinal(next, now);
      break;
    case "spyfall-vote":
      next.vote!.ballots.push({ seat: action.seat, approve: action.approve });
      if (next.vote!.ballots.length === next.players.length - 1) finishVote(next, now);
      break;
    case "spyfall-reveal":
      next.phase = "guess";
      next.deadline = now + ballotMs;
      next.guessOrder = [action.seat, ...next.spies.filter(index => index !== action.seat)];
      append(next, "Um espião interrompeu a rodada para palpitar.");
      break;
    case "spyfall-guess":
      finishGuess(next, action.locationId, now);
      break;
  }
  return next;
}

export function expireSpyfall(state: State, now = Date.now(), random: RandomIndex = randomInt): State {
  if (state.deadline === null || (now < state.deadline && !canAdvanceBotClock(state))) throw Error("ILLEGAL_ACTION");
  const next = structuredClone(state);
  switch (next.phase) {
    case "playing":
      next.phase = "discussion";
      next.deadline = now + finalDiscussionMs;
      next.question = null;
      append(next, "O tempo acabou. Discutam as suspeitas antes da votação final.");
      break;
    case "discussion":
      continueFinal(next, now);
      break;
    case "nomination":
      next.finalIndex++;
      continueFinal(next, now);
      break;
    case "vote":
      finishVote(next, now);
      break;
    case "guess":
      finishGuess(next, null, now);
      break;
    case "summary":
      next.round++;
      next.dealer = next.options.mode === "spyfall1" ? next.spies[0] : (next.dealer + 1) % next.players.length;
      deal(next, now, random);
      break;
    default:
      throw Error("ILLEGAL_ACTION");
  }
  return next;
}

export function decisionSeat(state: State): number | null {
  switch (state.phase) {
    case "playing": return state.turn;
    case "nomination": return finalSeat(state);
    case "guess": return state.guessOrder[state.guesses.length];
    default: return null;
  }
}

function canAdvanceBotClock(state: State) {
  return state.onlyBots && (state.phase === "summary" || state.phase === "discussion" || (state.phase === "playing" && state.answers >= state.players.length));
}

export function automaticSpyfall(state: State, now = Date.now(), random: RandomIndex = randomInt): SpyfallAction | { type: "step" } | null {
  if (state.deadline !== null && (now >= state.deadline || canAdvanceBotClock(state))) return { type: "step" };
  if (state.phase === "vote") {
    const index = seats(state).find(index => state.players[index].kind === "normal" && availableActions(state, index).includes("spyfall-vote"));
    return index === undefined ? null : { type: "spyfall-vote", seat: index, approve: random(2) === 0 };
  }
  const seat = decisionSeat(state);
  if (seat === null || state.players[seat].kind !== "normal") return null;
  if (state.phase === "guess") {
    const pack = locationPack(state.options);
    return { type: "spyfall-guess", seat, locationId: pack[random(pack.length)].id };
  }
  if (state.phase === "nomination") {
    const others = seats(state).filter(index => index !== seat);
    return { type: "spyfall-accuse", seat, target: others[random(others.length)] };
  }
  if (!state.usedAccusations.includes(seat) && (state.players.every(player => player.kind === "normal") || random(12) === 0)) {
    const others = seats(state).filter(index => index !== seat);
    return { type: "spyfall-accuse", seat, target: others[random(others.length)] };
  }
  if (state.spies.includes(seat) && state.answers > 0 && random(8) === 0) return { type: "spyfall-reveal", seat };
  if (state.question) return { type: "spyfall-answer", seat, text: "Depende muito do horário." };
  const targets = targetsForQuestion(state);
  return { type: "spyfall-ask", seat, target: targets[random(targets.length)], text: "O que costuma chamar atenção por aqui?" };
}

export function projectSpyfall(state: State, viewer: number | null): SpyfallView {
  const seat = viewer !== null && state.players[viewer]?.kind === "human" ? viewer : null;
  const byId = (id: string | null) => {
    const entry = id === null ? undefined : findLocation(state, id);
    return entry ? locationCard(entry) : null;
  };
  const location = locationCard(findLocation(state, state.locationId)!);
  const legalActions = seat === null ? [] : availableActions(state, seat);
  const isSpy = seat !== null && state.spies.includes(seat);
  let card: SpyfallView["card"] = null;
  if (seat !== null) {
    card = isSpy
      ? { kind: "spy", partner: state.options.knownSpies ? state.spies.find(index => index !== seat) ?? null : null }
      : { kind: "civilian", location, role: state.roles[seat]! };
  }
  return {
    game: "spyfall", mode: state.options.mode, round: state.round, rounds: Number(state.options.rounds),
    roleplay: state.options.roleplay, spyCount: state.spies.length === 2 ? 2 : 1,
    phase: state.phase, dealer: state.dealer, turn: state.turn, deadline: state.deadline,
    players: state.players, locations: locationPack(state.options).map(locationCard), card, log: state.log,
    question: state.phase === "playing" ? state.question : null,
    vote: state.vote ? {
      suspect: state.vote.suspect, by: state.vote.by, final: state.vote.final,
      cast: state.vote.ballots.length, required: requiredVotes(state),
    } : null,
    guesser: seat !== null && state.phase === "guess" ? state.guessOrder[state.guesses.length] : null,
    nomination: state.phase === "nomination" ? finalSeat(state) : null,
    previousGuess: seat !== null && state.phase === "guess" ? byId(state.guesses[0]?.locationId ?? null) : null,
    recap: state.result ? {
      ...state.result,
      reveal: seat === null ? null : {
        location, spies: state.spies, roles: state.roles,
        guesses: state.guesses.map(guess => ({ seat: guess.seat, location: byId(guess.locationId) })),
      },
    } : null,
    winners: state.winners,
    askTargets: legalActions.includes("spyfall-ask") ? targetsForQuestion(state) : [],
    accuseTargets: legalActions.includes("spyfall-accuse") ? seats(state).filter(index => index !== seat) : [],
    legalActions,
  };
}
