import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Choice, SocialAction, SocialId, SocialView } from "@croebet/shared";
import type { GameSetup } from "../../matches/driver.ts";
import { shuffleItems } from "../cards.ts";
export const person = z.object({
  name: z.string(),
  kind: z.enum(["human", "normal"]),
  active: z.boolean(),
  score: z.number().int(),
  /** Final placement for games that rank by elimination instead of score. */
  placement: z.number().int().positive().optional(),
});
export const base = z.object({
  players: z.array(person),
  round: z.number().int().positive(),
  turn: z.number().int().nonnegative(),
  phase: z.string(),
  log: z.array(z.string()),
  winners: z.array(z.number().int()),
  step: z.number().int(),
});
export type Base = z.infer<typeof base>;
export type Seats = { name: string; kind: "human" | "normal" }[];
export function initial(people: Seats): Base {
  return {
    players: people.map((p) => ({ ...p, active: true, score: 0 })),
    round: 1,
    turn: 0,
    phase: "start",
    winners: [],
    log: [],
    step: 0,
  };
}
export function shuffled<T>(cards: readonly T[]): T[] {
  return shuffleItems(cards, randomInt);
}
export function next(s: Base, from: number) {
  for (let n = 1; n <= s.players.length; n++) {
    const i = (from + n) % s.players.length;
    if (s.players[i].active) return i;
  }
  throw Error("Partida sem participantes ativos.");
}
export function others(s: Base, from: number) {
  return s.players
    .map((_, i) => (from + 1 + i) % s.players.length)
    .filter((i) => i !== from && s.players[i].active);
}
export const opt = (
  key: string,
  label: string,
  extra: Partial<Choice> = {},
): Choice => ({ key, label, ...extra });
export function log(s: Base, msg: string) {
  s.log = [...s.log.slice(-79), msg];
}
export function finish(s: Base, winners: number[], why: string) {
  s.winners = winners;
  s.phase = "over";
  log(s, why);
}
export function high(s: Base) {
  const best = Math.max(...s.players.map((p) => p.score));
  return s.players.flatMap((p, i) => (p.score === best ? [i] : []));
}
export type Screen = {
  heading: string;
  board?: string[];
  images?: number[];
  locations?: string[];
  privateInfo?: string[];
  hand?: number[];
  skull?: SocialView["skull"];
  coup?: SocialView["coup"];
  dixit?: SocialView["dixit"];
  deadline?: number | null;
  details?: string[];
};
export interface Rules<S extends Base> {
  id: SocialId;
  schema: z.ZodType<S>;
  setup: (p: Seats, options: unknown, input?: GameSetup) => S;
  screen: (s: S, viewer: number | null) => Screen;
  choices: (s: S, seat: number) => Choice[];
  move: (s: S, seat: number, key: string, text: string) => void;
  bot?: (
    choices: Choice[],
    s: S,
    seat: number,
  ) => { key: string; text?: string };
  /** Skull lets an eliminated challenger choose the next starter. Choices still authorize each action. */
  canActInactive?: boolean;
  botSeat?: (s: S) => number;
  systemAction?: (s: S) => string | undefined;
  deferredAutomaticMs?: number | { minimumMs: number; forState: (s: S) => number };
  concurrentAction?: (action: SocialAction) => boolean;
  decisionKey?: (s: S, seat: number) => string | null;
}
export function choose(choices: Choice[]) {
  return choices[randomInt(choices.length)];
}
