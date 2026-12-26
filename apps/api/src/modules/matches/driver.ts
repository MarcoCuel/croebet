import type { BotDifficulty } from "@croebet/shared";
import type { PoolClient } from "pg";

/** The executor owns persistence; the driver owns rules and public projections. */
export type GameDriver<State, View, Setup, Action> = {
  rulesVersion: number;
  /** Persisted updated_at anchors the interval. A state-dependent delay must be at least minimumMs. */
  deferredAutomaticMs?: number | { minimumMs: number; forState: (state: State) => number };
  create: (setup: Setup, username: string) => State;
  parse: (value: unknown) => State;
  project: (state: State) => View;
  apply: (state: State, action: Action) => State;
  automatic: (state: State) => Action | null;
  finished: (state: State) => boolean;
};

export type GameSetup = {
  setup: {name:string;kind:"human"|"normal";difficulty?:BotDifficulty}[];
  options: unknown;
  onlyBots?: boolean;
  content?: unknown;
  previous?: { state: unknown; seats: (number | null)[] };
};
export type GameOutcome = { winners:number[]; humanSeats:number[] };
export type GamePlayerSummary = {name:string;score:number;bot:boolean;winner:boolean;placement?:number};

export class SetupUnavailable extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

/** Unknown values cross the registry boundary only through the module's parsers. */
export type MatchDriver<View, Action> = GameDriver<unknown,View,GameSetup,Action> & {
  /** Timed rules run under the match lock without deferring ordinary bot chains. */
  timedAutomatic?: { minimumMs: number; action: (state: unknown, elapsedMs: number) => Action | null };
  membership?: (state: unknown, seat: number, name: string | null) => unknown;
  prepareCommand?: (client: PoolClient, roomId: string, state: unknown, seat: number, action: Action) => Promise<Action>;
  transient?: (action: Action) => boolean;
  prepareSetup?: (client: PoolClient, setup: GameSetup) => Promise<GameSetup>;
  /** authorize must bind stale commands to their phase and reject repeated submissions. */
  concurrentActions?: true | ((action: Action) => boolean);
  authorize?: (state:unknown,seat:number,action:Action)=>boolean;
  decision: (state:unknown)=>{seat:number;key:string}|null;
  decisionFor?: (state:unknown,seat:number)=>{seat:number;key:string}|null;
  human: (state:unknown,seat:number)=>boolean;
  replace: (state:unknown,seat:number)=>unknown;
  projectFor: (state:unknown,seat:number|null)=>View;
  eventAction: (action:Action)=>Action;
  outcome: (state:unknown)=>GameOutcome;
  summarize: (view:unknown)=>GamePlayerSummary[];
  snapshotOnly: boolean;
};
