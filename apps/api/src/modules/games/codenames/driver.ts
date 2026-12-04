import { z } from "zod";
import { communityWordSchema, codenamesGuessSecondsSchema, codenamesMasterSlotsSchema, codenamesTeamSchema, codenamesViewSchema, normalizeWord, type GameEngineAction } from "@croebet/shared";
import { SetupUnavailable, type MatchDriver } from "../../matches/driver.ts";
import type { GameView } from "@croebet/shared";
import { agentTurn, authorizeBoard, changeBoardMember, createBoard, expireGuesses, guessTimeExpired, parseBoard, playBoard, projectBoard, type State } from "./engine.ts";

const setupContent = z.object({
  masterSlots: codenamesMasterSlotsSchema.default(1),
  guessSeconds: codenamesGuessSecondsSchema.default(null),
});
const contentSchema = setupContent.extend({
  words: z.array(communityWordSchema).min(25),
  teams: z.array(z.enum(["brand", "secondary"]).nullable()).default([]),
});
const leaseGraceMs = 45_000;

export const codenamesDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  deferredAutomaticMs: 100,
  async prepareSetup(client, setup) {
    const { selectedTeams, ...settings } = setupContent.extend({
      selectedTeams: z.array(codenamesTeamSchema.nullable().optional()).optional(),
    }).parse(setup.content ?? {});
    const previous = setup.previous ? parseBoard(setup.previous.state) : null;
    const teams = setup.setup.map((_, index) => {
      const selected = selectedTeams?.[index];
      const seat = setup.previous?.seats[index];
      return selected !== undefined ? selected : seat == null ? null : previous?.players[seat]?.team ?? null;
    });
    const { rows } = await client.query<{ word: string }>(
      "select word from codenames_words where active order by (normalized=any($1::text[])), random() limit 25",
      [previous?.cards.map(card => normalizeWord(card.word)) ?? []],
    );
    if (rows.length < 25) throw new SetupUnavailable("NOT_ENOUGH_WORDS", "São necessárias 25 palavras aprovadas para abrir um tabuleiro.");
    return { ...setup, content: { ...settings, teams, words: rows.map(row => row.word) } };
  },
  create(setup) {
    const { words, masterSlots, guessSeconds, teams } = contentSchema.parse(setup.content);
    return createBoard(words, setup.setup.map((person, seat) => ({ name: person.name, team: teams[seat] ?? null })), masterSlots, undefined, guessSeconds);
  },
  parse: parseBoard,
  project: state => projectBoard(state as State, null),
  projectFor: (state, seat) => projectBoard(state as State, seat),
  membership: (state, seat, name) => changeBoardMember(state as State, seat, name),
  decision: () => null,
  decisionFor(privateState, seat) {
    const state = privateState as State;
    const person = state.players[seat];
    return agentTurn(state, seat) || (state.phase === "clue" && person?.present && person.master && person.team === state.team)
      ? { seat, key: `${state.round}:${state.phase}` } : null;
  },
  human: (state, seat) => !!(state as State).players[seat]?.present,
  replace: state => state,
  automatic(state) {
    const at = Date.now();
    return guessTimeExpired(state as State, at) ? { type: "word-timeout", at } : null;
  },
  finished: state => (state as State).phase === "finished",
  concurrentActions: action => "game" in action && action.game === "codenames" &&
    ["word-clue", "word-signal", "word-guess", "word-pass"].includes(action.type),
  authorize: (state, seat, action) => "game" in action && action.game === "codenames" && authorizeBoard(state as State, seat, action),
  async prepareCommand(client, roomId, state, seat, action) {
    if (!("game" in action) || action.game !== "codenames") throw Error("ILLEGAL_ACTION");
    const { rows: [clock] } = await client.query<{ now: string }>("select floor(extract(epoch from clock_timestamp()) * 1000)::bigint as now");
    const at = Number(clock.now);
    let reclaim: number[] = [];
    if (action.type === "word-master" && action.claim) {
      const board = state as State;
      const team = board.players[seat].team;
      if (board.players.filter(person => person.master && person.team === team).length >= board.masterSlots) {
        const offline = await client.query<{ seat: number }>(`select p.seat from game_match_players p
          join game_matches board on board.id=p.match_id
          where p.match_id=$1 and not exists(select 1 from match_presence live
            where live.match_id=board.continuous_room_id and live.user_id=p.user_id and live.expires_at>clock_timestamp())
          order by p.seat`, [roomId]);
        reclaim = offline.rows.flatMap(({ seat: candidate }) => {
          const person = board.players[candidate];
          return person?.master && person.team === team && person.grantedAt !== null && person.grantedAt + leaseGraceMs <= at ? [candidate] : [];
        }).slice(0, 1);
      }
    }
    return { type: "word-resolved", seat, action, at, reclaim };
  },
  apply(state, action) {
    if (action.type === "word-timeout") return expireGuesses(state as State, action.at);
    if (action.type === "word-resolved") return playBoard(state as State, action.seat, action.action, action.at, action.reclaim);
    return state;
  },
  transient: action => action.type === "word-resolved" && action.action.type === "word-signal",
  eventAction: () => ({ type: "step" }),
  outcome: () => ({ winners: [], humanSeats: [] }),
  summarize: view => codenamesViewSchema.parse(view).players.map(person => ({ name: person.name, score: 0, bot: false, winner: false })),
};
