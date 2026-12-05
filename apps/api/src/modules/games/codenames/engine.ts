import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  clueQuantitySchema, communityWordSchema, codenamesClueSchema, codenamesEventSchema,
  codenamesIdentitySchema, codenamesMasterSlotsSchema, codenamesPlayerSchema,
  codenamesTeamSchema, codenamesViewSchema, normalizeWord,
  type CodenamesAction, type CodenamesEvent, type CodenamesTeam, type CodenamesView,
} from "@croebet/shared";
import { shuffleItems } from "../cards.ts";

const cellIndex = z.number().int().min(0).max(24);
const playerSchema = codenamesPlayerSchema.extend({
  exposed: z.boolean(),
  grantedAt: z.number().int().nullable(),
  signal: cellIndex.nullable().optional(),
  signals: z.array(cellIndex).max(25).optional(),
}).transform(({ signal, signals, ...person }) => ({
  ...person,
  signals: signals ?? (signal == null ? [] : [signal]),
}));
const stateSchema = codenamesViewSchema.omit({ cards: true, players: true, viewer: true }).extend({
  players: z.array(playerSchema),
  cards: z.array(z.object({ word: communityWordSchema, identity: codenamesIdentitySchema, revealed: z.boolean() }).strict()).length(25),
}).superRefine((state, ctx) => {
  const counts = { secondary: 0, brand: 0, neutral: 0, assassin: 0 };
  const remaining = { secondary: 0, brand: 0 };
  for (const card of state.cards) {
    counts[card.identity]++;
    if (!card.revealed && (card.identity === "brand" || card.identity === "secondary")) remaining[card.identity]++;
  }
  const normalized = state.cards.map(card => normalizeWord(card.word));
  if (new Set(normalized).size !== 25 || counts.neutral !== 7 || counts.assassin !== 1 ||
      ![8, 9].includes(counts.brand) || counts.brand + counts.secondary !== 17 ||
      remaining.brand !== state.remaining.brand || remaining.secondary !== state.remaining.secondary) {
    ctx.addIssue({ code: "custom", message: "Tabuleiro inválido." });
  }
  for (const team of codenamesTeamSchema.options) {
    if (state.players.filter(player => player.team === team && player.master).length > state.masterSlots)
      ctx.addIssue({ code: "custom", message: "Limite de mestres excedido." });
  }
  if (state.players.some(player => player.master && (!player.exposed || !player.present || !player.team || player.grantedAt === null)))
    ctx.addIssue({ code: "custom", message: "Permissão inválida." });
});
export type State = z.infer<typeof stateSchema>;
export const parseBoard = (state: unknown) => stateSchema.parse(state);
const player = (name: string, team: CodenamesTeam | null = null): State["players"][number] =>
  ({ name, present: true, team, master: false, exposed: false, grantedAt: null, signals: [] });
export const otherTeam = (team: CodenamesTeam): CodenamesTeam => team === "brand" ? "secondary" : "brand";
const addEvents = (state: State, ...events: CodenamesEvent[]) => { state.history = [...events.reverse(), ...state.history].slice(0, 100); };

export function createBoard(words: string[], roster: { name: string; team: CodenamesTeam | null; master?: boolean }[], masterSlots: number, randomIndex = randomInt, guessSeconds: number | null = null): State {
  const unique = [...new Map(words.map(word => [normalizeWord(word), communityWordSchema.parse(word)])).values()];
  if (unique.length < 25) throw Error("NOT_ENOUGH_WORDS");
  codenamesMasterSlotsSchema.parse(masterSlots);
  const team = codenamesTeamSchema.options[randomIndex(2)];
  const identities = shuffleItems([
    ...Array.from({ length: 9 }, () => team),
    ...Array.from({ length: 8 }, () => otherTeam(team)),
    ...Array.from({ length: 7 }, () => "neutral" as const), "assassin" as const,
  ], randomIndex);
  const grantedAt = Date.now();
  return parseBoard({
    game: "codenames", round: 1, team, phase: "clue", masterSlots, winner: null,
    remaining: { brand: team === "brand" ? 9 : 8, secondary: team === "secondary" ? 9 : 8 },
    clue: null, guesses: 0, limit: null, players: roster.map(person => ({
      ...player(person.name, person.team),
      ...(person.master ? { master: true, exposed: true, grantedAt } : {}),
    })),
    guessSeconds, guessDeadline: null,
    cards: shuffleItems(unique, randomIndex).slice(0, 25).map((word, index) => ({ word, identity: identities[index], revealed: false })),
    history: [codenamesEventSchema.parse({ kind: "start", team })],
  });
}

function dropMaster(state: State, seat: number) {
  const person = state.players[seat];
  if (person.master) addEvents(state, { kind: "master", seat, claim: false });
  person.master = false;
  person.grantedAt = null;
  person.signals = [];
}
export function changeBoardMember(state: State, seat: number, name: string | null): State {
  const next = structuredClone(state);
  const person = next.players[seat];
  if (name !== null) {
    if (person?.present) return state;
    if (!person && seat !== next.players.length) throw Error("INVALID_SEAT");
    next.players[seat] = { ...player(name), exposed: person?.exposed ?? false };
    addEvents(next, { kind: "join", seat });
  } else {
    if (!person?.present) return state;
    dropMaster(next, seat);
    person.present = false;
    person.team = null;
    addEvents(next, { kind: "leave", seat });
  }
  return next;
}

export function agentTurn(state: State, seat: number) {
  const person = state.players[seat];
  return state.phase === "guess" && !!person?.present && person.team === state.team && !person.exposed;
}
export function authorizeBoard(state: State, seat: number, action: CodenamesAction, at = Date.now()) {
  const person = state.players[seat];
  if (!person?.present || state.phase === "finished") return false;
  if (action.type === "word-team") return !person.exposed && action.team !== person.team;
  if (action.type === "word-master") return action.claim && !!person.team && !person.exposed &&
    state.players.filter(candidate => candidate.master && candidate.team === person.team).length < state.masterSlots;
  if (action.turn !== state.round) return false;
  if (action.type === "word-clue") {
    return state.phase === "clue" && person.master && person.team === state.team &&
      !state.cards.some(card => !card.revealed && normalizeWord(card.word) === normalizeWord(action.clue.word));
  }
  if (!agentTurn(state, seat) || guessTimeExpired(state, at)) return false;
  if (action.type === "word-signal") return !state.cards[action.cell].revealed;
  if (action.guess !== state.guesses) return false;
  return action.type === "word-pass" ? state.guesses > 0 : !state.cards[action.cell].revealed;
}

function nextTurn(state: State) {
  state.team = otherTeam(state.team);
  state.round++;
  state.phase = "clue";
  state.clue = null;
  state.guesses = 0;
  state.limit = null;
  state.guessDeadline = null;
  for (const person of state.players) person.signals = [];
  addEvents(state, { kind: "turn", team: state.team });
}

export function guessTimeExpired(state: State, at: number) {
  return state.phase === "guess" && state.guessDeadline !== null && at >= state.guessDeadline;
}

export function expireGuesses(state: State, at: number): State {
  if (!guessTimeExpired(state, at)) return state;
  const next = structuredClone(state);
  nextTurn(next);
  return next;
}

export function playBoard(state: State, seat: number, action: CodenamesAction, grantedAt: number): State {
  if (!authorizeBoard(state, seat, action, grantedAt)) return state;
  const next = structuredClone(state);
  const person = next.players[seat];
  switch (action.type) {
    case "word-team":
      person.signals = [];
      person.team = action.team;
      addEvents(next, { kind: "team", seat, team: action.team });
      break;
    case "word-master":
      person.master = true;
      person.exposed = true;
      person.grantedAt = grantedAt;
      person.signals = [];
      addEvents(next, { kind: "master", seat, claim: true });
      break;
    case "word-clue": {
      const quantity = clueQuantitySchema.parse(action.clue.quantity);
      next.clue = codenamesClueSchema.parse(action.clue);
      next.limit = quantity === 0 || quantity === "unlimited" ? null : quantity + 1;
      next.guessDeadline = next.guessSeconds === null ? null : grantedAt + next.guessSeconds * 1000;
      next.phase = "guess";
      addEvents(next, { kind: "clue", seat, clue: next.clue });
      break;
    }
    case "word-signal":
      person.signals = person.signals.includes(action.cell)
        ? person.signals.filter(cell => cell !== action.cell)
        : [...person.signals, action.cell];
      break;
    case "word-pass":
      nextTurn(next);
      break;
    case "word-guess": {
      const card = next.cards[action.cell];
      card.revealed = true;
      next.guesses++;
      for (const candidate of next.players) candidate.signals = candidate.signals.filter(cell => cell !== action.cell);
      addEvents(next, { kind: "reveal", seat, word: card.word, identity: card.identity, team: next.team });
      if (card.identity === "brand" || card.identity === "secondary") {
        next.remaining[card.identity]--;
        if (next.remaining[card.identity] === 0) next.winner = card.identity;
      }
      if (card.identity === "assassin") next.winner = otherTeam(next.team);
      if (next.winner) {
        next.phase = "finished";
        next.guessDeadline = null;
        for (const candidate of next.players) candidate.signals = [];
        addEvents(next, { kind: "win", team: next.winner });
      } else if (card.identity !== next.team || next.guesses === next.limit) nextTurn(next);
      break;
    }
  }
  return next;
}

export function projectBoard(state: State, seat: number | null, { includeSignals = true } = {}): CodenamesView {
  const viewer = seat === null ? null : state.players[seat];
  const master = !!viewer?.present && viewer.master;
  const signals = includeSignals && state.phase === "guess";
  return {
    game: state.game, round: state.round, team: state.team, phase: state.phase, masterSlots: state.masterSlots,
    winner: state.winner, remaining: state.remaining, clue: state.clue, guesses: state.guesses, limit: state.limit,
    guessSeconds: state.guessSeconds, guessDeadline: state.guessDeadline,
    history: state.history,
    viewer: viewer?.present && seat !== null ? { seat, exposed: viewer.exposed } : null,
    players: state.players.map(({ name, team, present, master }) => ({ name, team, present, master })),
    cards: state.cards.map((card, index) => ({
      word: card.word, revealed: card.revealed,
      identity: master || card.revealed || state.phase === "finished" ? card.identity : null,
      signals: signals ? state.players.flatMap((person, indexSeat) => person.signals.includes(index) ? [indexSeat] : []) : [],
    })),
  };
}
