import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  sextouActionSchema, sextouCardSchema, sextouHandSize, sextouOptionsSchema, sextouPlayerLimit, sextouRowCost, sextouRowLimit, sextouRows,
  sextouSeatSchema, sextouTargetRow, sextouTopCard, sextouViewSchema,
  type GameEngineAction, type SextouAction, type SextouPlay, type SextouView,
} from "@croebet/shared";
import type { GameSetup } from "../../matches/driver.ts";
import { shuffled } from "../social/common.ts";
import { cheapestRow, pickSextouBot } from "./bot.ts";

export const sextouTiming = { reveal: 2_200, place: 1_100, crowdedPlace: 800, paid: 2_400, joke: 700, pay: 15_000, summary: 12_000 } as const;
const crowd = 6;

const integer = z.number().int();
export const sextouStateSchema = z.object({
  options: sextouOptionsSchema,
  players: z.array(z.object({
    name: z.string(), kind: z.enum(["human", "normal"]), score: integer.min(0), roundScore: integer.min(0),
    hand: z.array(sextouCardSchema), pick: sextouCardSchema.nullable(), done: z.boolean(),
  }).strict()).min(2).max(10),
  phase: sextouViewSchema.shape.phase,
  round: integer.positive(), turn: integer.min(1).max(sextouHandSize),
  rows: sextouViewSchema.shape.rows,
  plays: sextouViewSchema.shape.plays,
  active: integer.min(0).nullable(),
  /** When each bot shows that it has chosen. */
  bots: z.array(z.object({ seat: sextouSeatSchema, at: integer }).strict()),
  deadline: integer.nullable(), duration: integer.min(0),
  history: sextouViewSchema.shape.history, winners: z.array(sextouSeatSchema), log: z.array(z.string()),
}).strict();
export type SextouState = z.infer<typeof sextouStateSchema>;
type Player = SextouState["players"][number];

const bills = (amount: number) => amount === 1 ? "1 conta" : `${amount} contas`;
const names = (state: SextouState, seats: number[]) => new Intl.ListFormat("pt-BR").format(seats.map(seat => state.players[seat].name));
const phase = (state: SextouState, name: SextouState["phase"], duration: number, now: number): SextouState =>
  ({ ...state, phase: name, duration, deadline: duration ? now + duration : null });
const addLog = (state: SextouState, message: string): SextouState => ({ ...state, log: [...state.log, message] });
const change = (state: SextouState, seat: number, patch: Partial<Player>): SextouState =>
  ({ ...state, players: state.players.map((player, index) => index === seat ? { ...player, ...patch } : player) });
const humansDone = (state: SextouState) => state.players.every(player => player.kind !== "human" || player.done);
const everyoneDone = (state: SextouState) => state.players.every(player => player.done);

export function createSextou(input: GameSetup, now = Date.now()): SextouState {
  const options = sextouOptionsSchema.parse(input.options);
  if (input.setup.length < 2 || input.setup.length > sextouPlayerLimit(options)) throw Error("Quantidade de jogadores inválida.");
  return openRound({
    options, phase: "choose", round: 1, turn: 1, rows: [[1], [2], [3], [4]], plays: [], active: null, bots: [], deadline: null, duration: 0,
    players: input.setup.map(({ name, kind }) => ({ name, kind, score: 0, roundScore: 0, hand: [], pick: null, done: false })),
    history: [], winners: [], log: ["Partida iniciada."],
  }, 1, now);
}

function openRound(state: SextouState, round: number, now: number) {
  const count = state.players.length;
  const deck = shuffled(Array.from({ length: sextouTopCard(state.options, count) }, (_, index) => index + 1));
  const ascending = (a: number, b: number) => a - b;
  const start = count * sextouHandSize;
  return openTurn({
    ...state, round, plays: [], rows: deck.slice(start, start + sextouRows).sort(ascending).map(card => [card]),
    players: state.players.map((player, seat) => ({ ...player, roundScore: 0,
      hand: deck.slice(seat * sextouHandSize, (seat + 1) * sextouHandSize).sort(ascending) })),
  }, 1, now);
}

function openTurn(state: SextouState, turn: number, now: number): SextouState {
  const topCard = sextouTopCard(state.options, state.players.length);
  const duration = Number(state.options.seconds) * 1_000;
  return phase({
    ...state, turn, active: null,
    players: state.players.map(player => ({ ...player, done: false,
      pick: player.kind === "normal" ? pickSextouBot(player.hand, state.rows, state.players.length, topCard) : null })),
    bots: state.players.flatMap((player, seat) => player.kind === "normal" ? [{ seat, at: now + randomInt(900, Math.min(6_500, duration - 1_000)) }] : [])
      .sort((a, b) => a.at - b.at),
  }, "choose", duration, now);
}

/** Once nobody is left to wait for, the remaining bots stop pretending to think. */
function settleChoice(state: SextouState, now: number): SextouState {
  if (everyoneDone(state)) return openReveal(state, now);
  if (!humansDone(state)) return state;
  return { ...state, bots: state.bots.map((bot, index) => ({ ...bot, at: Math.min(bot.at, now + (index + 1) * 200) })) };
}

function openReveal(state: SextouState, now: number): SextouState {
  const cards = state.players.map(player => player.pick ?? player.hand[randomInt(player.hand.length)]);
  const plays: SextouPlay[] = cards.map((card, seat) => ({ seat, card, row: null, paid: 0, low: false })).sort((a, b) => a.card - b.card);
  return phase({ ...state, plays, active: null, bots: [],
    players: state.players.map((player, seat) => ({ ...player, pick: null, done: false, hand: player.hand.filter(card => card !== cards[seat]) })),
  }, "reveal", sextouTiming.reveal, now);
}

function resolveNext(state: SextouState, active: number, now: number): SextouState {
  const play = state.plays[active];
  if (!play) return closeTurn(state, now);
  const row = sextouTargetRow(state.rows, play.card);
  if (row !== null) return place({ ...state, active }, row, false, now);
  const waiting = { ...state, active, plays: state.plays.map((item, index) => index === active ? { ...item, low: true } : item) };
  return state.players[play.seat].kind === "human" ? phase(waiting, "pay", sextouTiming.pay, now)
    : place(waiting, cheapestRow(state.rows), true, now);
}

function place(state: SextouState, row: number, low: boolean, now: number): SextouState {
  const { seat, card } = state.plays[state.active!];
  const taken = low || state.rows[row].length === sextouRowLimit;
  const paid = taken ? sextouRowCost(state.rows[row]) : 0;
  const player = state.players[seat];
  const next = change({ ...state,
    rows: state.rows.map((cards, index) => index !== row ? cards : taken ? [card] : [...cards, card]),
    plays: state.plays.map((play, index) => index === state.active ? { ...play, row, paid, low } : play),
  }, seat, { roundScore: player.roundScore + paid });
  const pause = (taken ? sextouTiming.paid : state.players.length > crowd ? sextouTiming.crowdedPlace : sextouTiming.place)
    + (card === 67 || card === 69 ? sextouTiming.joke : 0);
  return phase(taken ? addLog(next, `${player.name} ${low ? `jogou o ${card}, baixo demais, e pagou` : `colocou a sexta carta (${card}) e pagou`} ${bills(paid)}.`) : next,
    "resolve", pause, now);
}

function closeTurn(state: SextouState, now: number): SextouState {
  if (state.players.some(player => player.hand.length)) return openTurn(state, state.turn + 1, now);
  const scores = state.players.map(player => player.roundScore), most = Math.max(...scores);
  const scored: SextouState = { ...state, active: null, history: [...state.history, scores],
    players: state.players.map(player => ({ ...player, score: player.score + player.roundScore, done: false })) };
  const next = addLog(scored, most === 0 ? `Ninguém pagou nada na rodada ${state.round}.`
    : `${names(state, scores.flatMap((score, seat) => score === most ? [seat] : []))}: quem mais pagou na rodada ${state.round}, com ${bills(most)}.`);
  const totals = next.players.map(player => player.score), amount = Number(state.options.end.slice(1));
  const finished = state.options.end.startsWith("p") ? Math.max(...totals) >= amount : state.round >= amount;
  if (!finished) return phase(next, "summary", sextouTiming.summary, now);
  const least = Math.min(...totals);
  return addLog(phase({ ...next, winners: totals.flatMap((total, seat) => total === least ? [seat] : []) }, "over", 0, now), "Partida encerrada.");
}

function advance(state: SextouState, now: number): SextouState {
  switch (state.phase) {
    case "choose": return openReveal(state, now);
    case "reveal": return resolveNext(state, 0, now);
    case "resolve": return resolveNext(state, state.active! + 1, now);
    case "pay": return place(state, cheapestRow(state.rows), true, now);
    case "summary": return openRound(state, state.round + 1, now);
    default: throw Error("ILLEGAL_ACTION");
  }
}

/** Round and turn bind a late command to the moment it was made for. */
export function canPlaySextou(state: SextouState, action: SextouAction, now = Date.now()) {
  const player = state.players[action.seat];
  if (player?.kind !== "human" || action.round !== state.round || action.turn !== state.turn || state.deadline === null || now >= state.deadline) return false;
  switch (action.type) {
    case "sextou-choose": return state.phase === "choose" && player.hand.includes(action.card) &&
      !(player.pick === action.card && player.done === action.confirm);
    case "sextou-pay": return state.phase === "pay" && state.plays[state.active!].seat === action.seat;
    case "sextou-ready": return state.phase === "summary" && !player.done;
  }
}

export const isSextouDue = (state: SextouState, now = Date.now()) => state.deadline !== null && now >= state.deadline;
export const isSextouBotDue = (state: SextouState, now = Date.now()) => state.phase === "choose" && !!state.bots.length && state.bots[0].at <= now;

export function applySextou(state: SextouState, action: GameEngineAction, now = Date.now()): SextouState {
  if (action.type === "sextou-timeout") {
    if (!isSextouDue(state, now)) throw Error("ILLEGAL_ACTION");
    return advance(state, now);
  }
  if (action.type === "sextou-bot-step") {
    if (!isSextouBotDue(state, now)) throw Error("ILLEGAL_ACTION");
    const [{ seat }, ...bots] = state.bots;
    return settleChoice(change({ ...state, bots }, seat, { done: true }), now);
  }
  const move = sextouActionSchema.parse(action);
  if (!canPlaySextou(state, move, now)) throw Error("ILLEGAL_ACTION");
  switch (move.type) {
    case "sextou-choose": return settleChoice(change(state, move.seat, { pick: move.card, done: move.confirm }), now);
    case "sextou-pay": return place(state, move.row, true, now);
    case "sextou-ready": {
      const next = change(state, move.seat, { done: true });
      return humansDone(next) ? openRound(next, next.round + 1, now) : next;
    }
  }
}

/** A bot takes the seat and finishes whatever the table was waiting for. */
export function leaveSextou(state: SextouState, seat: number, now = Date.now()): SextouState {
  const player = state.players[seat];
  if (player?.kind !== "human" || state.phase === "over") throw Error("ILLEGAL_ACTION");
  const next = addLog(change(state, seat, { kind: "normal" }), `${player.name} saiu da partida. Um bot assumiu a vaga.`);
  if (state.phase === "choose") return settleChoice(change(next, seat, { done: true,
    pick: player.pick ?? pickSextouBot(player.hand, state.rows, state.players.length, sextouTopCard(state.options, state.players.length)) }), now);
  if (state.phase === "pay" && state.plays[state.active!].seat === seat) return place(next, cheapestRow(state.rows), true, now);
  if (state.phase === "summary" && next.players.some(item => item.kind === "human") && humansDone(next)) return openRound(next, next.round + 1, now);
  return next;
}

export function projectSextou(state: SextouState, viewer: number | null, now = Date.now()): SextouView {
  const own = viewer === null ? undefined : state.players[viewer];
  const visible = own?.kind === "human" ? own : undefined;
  // While the round is being played its bills already count in the total on screen.
  const open = state.phase !== "summary" && state.phase !== "over";
  return {
    game: "sextou", phase: state.phase, end: state.options.end, short: state.options.short,
    round: state.round, turn: state.turn, rows: state.rows, plays: state.plays, active: state.active,
    players: state.players.map(player => ({ name: player.name, kind: player.kind, score: player.score + (open ? player.roundScore : 0),
      roundScore: player.roundScore, cards: player.hand.length, done: player.done })),
    hand: visible?.hand ?? [], pick: visible?.pick ?? null,
    timer: { deadline: state.deadline, duration: state.duration, serverNow: now },
    history: state.history, winners: state.winners, log: state.log,
  };
}
