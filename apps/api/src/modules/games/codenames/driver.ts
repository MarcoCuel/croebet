import { z } from "zod";
import { communityWordSchema, codenamesMasterSlotsSchema, codenamesViewSchema, normalizeWord, type GameEngineAction } from "@croebet/shared";
import { SetupUnavailable, type MatchDriver } from "../../matches/driver.ts";
import type { GameView } from "@croebet/shared";
import { agentTurn, authorizeBoard, changeBoardMember, createBoard, parseBoard, playBoard, projectBoard, type State } from "./engine.ts";

const contentSchema = z.object({
  words: z.array(communityWordSchema).min(25),
  masterSlots: codenamesMasterSlotsSchema,
  teams: z.array(z.enum(["brand", "secondary"]).nullable()).default([]),
});
const setupContent = z.object({ masterSlots: codenamesMasterSlotsSchema.default(1) });
const leaseGraceMs = 45_000;

export const codenamesDriver: MatchDriver<GameView, GameEngineAction> = {
  rulesVersion: 1,
  snapshotOnly: true,
  async prepareSetup(client, setup) {
    const { masterSlots } = setupContent.parse(setup.content ?? {});
    const previous = setup.previous ? parseBoard(setup.previous.state) : null;
    const teams = setup.previous?.seats.map(seat => seat === null ? null : previous?.players[seat]?.team ?? null);
    const { rows } = await client.query<{ word: string }>(
      "select word from codenames_words where active order by (normalized=any($1::text[])), random() limit 25",
      [previous?.cards.map(card => normalizeWord(card.word)) ?? []],
    );
    if (rows.length < 25) throw new SetupUnavailable("NOT_ENOUGH_WORDS", "São necessárias 25 palavras aprovadas para abrir um tabuleiro.");
    return { ...setup, content: { masterSlots, teams, words: rows.map(row => row.word) } };
  },
  create(setup) {
    const { words, masterSlots, teams } = contentSchema.parse(setup.content);
    return createBoard(words, setup.setup.map((person, seat) => ({ name: person.name, team: teams[seat] ?? null })), masterSlots);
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
  automatic: () => null,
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
  apply: (state, action) => action.type === "word-resolved" ? playBoard(state as State, action.seat, action.action, action.at, action.reclaim) : state,
  transient: action => action.type === "word-resolved" && action.action.type === "word-signal",
  eventAction: () => ({ type: "step" }),
  outcome: () => ({ winners: [], humanSeats: [] }),
  summarize: view => codenamesViewSchema.parse(view).players.map(person => ({ name: person.name, score: 0, bot: false, winner: false })),
};
