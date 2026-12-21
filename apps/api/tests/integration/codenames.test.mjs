import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createDatabase } from "../../dist/db/client.js";
import { readGameHistory, readMatchReplay, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { manageWordBank, readWordBank, readWordVotes, submitWordSuggestion, voteOnWord } from "../../dist/modules/games/codenames/word-bank.js";
import { advanceDeferredMatches, commandMatch, createMatch, getRoomSync, listLobbies, lobbyAction } from "../../dist/modules/matches/service.js";

async function account(pool, role = "user") {
  const name = "Linha_" + randomUUID().replaceAll("-", "").slice(0, 12);
  const { rows: [{ id }] } = await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id", [name, role]);
  const session = tokenHash(randomUUID());
  await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [session, id]);
  return [id, session];
}
async function connection(t) {
  assert.ok(process.env.TEST_DATABASE_URL, "Use um banco exclusivo de teste");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  return pool;
}

export async function checkContinuousRoom(pool) {
  const host = await account(pool, "developer");
  const [a, b, c, d, preselected] = await Promise.all(Array.from({ length: 5 }, () => account(pool)));
  const input = { requestId: randomUUID(), development: true, game: "codenames", capacity: 12, options: { mode: "codenames", name: "Mesa contínua" } };
  await assert.rejects(createMatch(pool, ...a, input), { code: "GAME_TEST_FORBIDDEN" });
  const root = await createMatch(pool, ...host, input);
  const sync = actor => getRoomSync(pool, actor[0], root.code);
  const operation = (actor, kind, values = {}) => lobbyAction(pool, ...actor, root.code, kind, { commandId: randomUUID(), ...values });
  const start = async (masterSlots = 1, guessSeconds = null) => operation(host, "start", { expectedVersion: (await sync(host)).room.version, masterSlots, guessSeconds });
  assert.equal((await sync(a)).board, null);
  await assert.rejects(operation(a, "choose-team", { team: null }), { code: "NOT_A_PARTICIPANT" });
  await operation(host, "choose-team", { team: "secondary" });
  await operation(a, "choose-team", { team: "brand" });
  assert.equal((await sync(a)).room.options.teamChoices[host[0]], "secondary");
  assert.equal((await sync(a)).room.options.teamChoices[a[0]], "brand");
  await operation(preselected, "choose-team", { team: "brand" });
  await operation(preselected, "choose-master", { claim: true });
  await assert.rejects(operation(a, "choose-master", { claim: true }), { code: "MASTER_SLOTS_OCCUPIED" });
  const setSlots = async masterSlots => operation(host, "set-master-slots", { expectedVersion: (await sync(host)).room.version, masterSlots });
  await setSlots(2);
  await operation(a, "choose-master", { claim: true });
  await assert.rejects(setSlots(1), { code: "MASTER_SLOTS_OCCUPIED" });
  await assert.rejects(start(1), { code: "MASTER_SLOTS_OCCUPIED" });
  assert.equal((await sync(a)).board, null);
  await operation(a, "choose-master", { claim: false });
  await setSlots(1);
  await start();
  const fresh = (await sync(host)).board;
  const play = (actor, board, fields) => commandMatch(pool, ...actor, board.code, {
    commandId: randomUUID(), expectedVersion: board.version, action: { game: "codenames", ...fields },
  });
  assert.equal(fresh.state.players[fresh.state.viewer.seat].team, "secondary");
  assert.equal((await sync(host)).room.options.teamChoices, undefined);
  const initialMaster = (await sync(preselected)).board.state;
  assert.equal(initialMaster.players[initialMaster.viewer.seat].master, true);
  assert.ok(initialMaster.cards.every(card => card.identity !== null));
  await assert.rejects(operation(a, "choose-master", { claim: true }), { code: "BOARD_PLAYING" });
  await play(host, fresh, { type: "word-team", team: null });
  await operation(preselected, "leave");
  assert.equal(fresh.status, "playing");
  assert.equal((await listLobbies(pool, c[0])).continuousRooms.find(item => item.room.id === root.id)?.boardStatus, "playing");
  assert.ok(fresh.state.cards.every(card => card.identity === null));
  assert.equal((await sync(c)).board.state.viewer, null);
  await assert.rejects(getRoomSync(pool, null, root.code), { code: "NOT_FOUND" });
  await assert.rejects(getRoomSync(pool, c[0], fresh.code), { code: "NOT_FOUND" });
  await Promise.all([a, b, c, d].map(actor => operation(actor, "choose-team", { team: fresh.state.team })));
  const joined = await sync(c);
  assert.equal(joined.board.state.players[joined.board.state.viewer.seat].team, fresh.state.team);
  assert.equal(joined.board.id, fresh.id);
  assert.equal(joined.board.state.round, fresh.state.round);
  const beforeMaster = (await sync(a)).board;
  const attempts = await Promise.allSettled([a, b].map(actor => play(actor, beforeMaster, { type: "word-master", claim: true })));
  assert.equal(attempts.filter(item => item.status === "fulfilled").length, 1);
  const master = attempts[0].status === "fulfilled" ? a : b;
  const other = master === a ? b : a;
  const visible = (await sync(master)).board;
  assert.ok(visible.state.cards.every(card => card.identity !== null));
  assert.ok((await getRoomSync(pool, master[0], visible.code)).room.state.cards.every(card => card.identity !== null));
  assert.ok((await sync(other)).board.state.cards.every(card => card.identity === null));
  const running = await readMatchReplay(pool, (await pool.query("select game_id from game_matches where id=$1", [visible.id])).rows[0].game_id, visible.id, 0, 100);
  assert.ok(running.frames.every(frame => frame.state.viewer === null && frame.state.cards.every(card => card.identity === null)));
  await assert.rejects(readOwnMatchReplay(pool, master[0], visible.code, 0, 100), { code: "NOT_FOUND" });

  const team = fresh.state.team;
  await assert.rejects(operation(master, "choose-team", { team: team === "brand" ? "secondary" : "brand" }), { code: "MASTER_ROLE_LOCKED" });
  await assert.rejects(play(master, visible, { type: "word-team", team: null }), { code: "NOT_YOUR_TURN" });
  await assert.rejects(play(master, visible, { type: "word-master", claim: false }), { code: "NOT_YOUR_TURN" });
  await assert.rejects(play(other, visible, { type: "word-master", claim: true }), { code: "NOT_YOUR_TURN" });
  await operation(master, "leave");
  await assert.rejects(operation(master, "choose-team", { team }), { code: "MASTER_ROLE_LOCKED" });
  await operation(master, "join");
  const rejoined = (await sync(master)).board.state;
  assert.equal(rejoined.viewer.exposed, true);
  assert.equal(rejoined.players[rejoined.viewer.seat].team, null);
  assert.ok(rejoined.cards.every(card => card.identity === null));
  await assert.rejects(play(master, (await sync(master)).board, { type: "word-team", team }), { code: "NOT_YOUR_TURN" });
  await play(other, (await sync(other)).board, { type: "word-master", claim: true });
  const clueBoard = (await sync(other)).board;
  const clue = { type: "word-clue", turn: 1, clue: { word: "Cartografia", quantity: "unlimited" } };
  const clues = await Promise.allSettled([play(other, clueBoard, clue), play(other, clueBoard, { ...clue, clue: { ...clue.clue, word: "Sutileza" } })]);
  assert.equal(clues.filter(item => item.status === "fulfilled").length, 1);
  const now = (await sync(other)).board;
  const cells = now.state.cards.flatMap((card, cell) => card.identity === team ? [cell] : []);
  await assert.rejects(play(master, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[0] }), { code: "NOT_YOUR_TURN" });
  await Promise.all([
    play(c, now, { type: "word-signal", turn: 1, cell: cells[0] }),
    play(c, now, { type: "word-signal", turn: 1, cell: cells[1] }),
    play(d, now, { type: "word-signal", turn: 1, cell: cells[0] }),
  ]);
  const marked = (await sync(d)).board.state.cards;
  assert.equal(marked[cells[0]].signals.length, 2);
  assert.equal(marked[cells[1]].signals.length, 1);
  const spectator = (await sync(preselected)).board.state;
  assert.equal(spectator.viewer, null);
  assert.deepEqual(spectator.cards[cells[0]].signals, marked[cells[0]].signals);
  assert.deepEqual(spectator.cards[cells[1]].signals, marked[cells[1]].signals);
  assert.ok(spectator.cards.every(card => card.identity === null));
  const guesses = await Promise.allSettled([
    play(c, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[0] }),
    play(d, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[1] }),
  ]);
  assert.equal(guesses.filter(item => item.status === "fulfilled").length, 1);
  const current = (await sync(other)).board;
  assert.equal(current.state.cards.filter(card => card.revealed).length, 1);
  assert.equal(current.state.cards[cells[0]].signals.length, current.state.cards[cells[0]].revealed ? 0 : 2);
  assert.equal(current.state.cards[cells[1]].signals.length, current.state.cards[cells[1]].revealed ? 0 : 1);
  await play(c, current, { type: "word-guess", turn: 1, guess: 1, cell: current.state.cards.findIndex(card => card.identity === "assassin") });
  const ended = (await sync(host)).board;
  assert.equal(ended.status, "finished");
  assert.ok(ended.state.cards.every(card => card.identity !== null));
  const replay = await readOwnMatchReplay(pool, c[0], ended.code, 0, 100);
  assert.equal(replay.match.players.some(person => person.userId === c[0]), true);
  assert.equal(replay.frames.filter(frame => frame.state.phase === "finished").length, 1);
  assert.ok(replay.frames.every(frame => frame.state.viewer === null && frame.state.cards.every(card => !card.signals.length)));
  assert.ok(replay.frames.filter(frame => frame.state.phase !== "finished").every(frame => frame.state.cards.every(card => card.revealed === (card.identity !== null))));
  assert.ok(replay.frames.every(frame => frame.state.history.every(event => event.kind !== "signal")));
  await start(2, 60);
  const next = (await sync(master)).board;
  assert.notEqual(next.code, fresh.code);
  assert.equal(next.state.masterSlots, 2);
  assert.equal(next.state.guessSeconds, 60);
  assert.equal(next.state.viewer.exposed, false);
  assert.equal(next.state.clue, null);
  assert.ok(next.state.cards.every(card => !card.revealed && card.identity === null));
  assert.equal(new Set([...ended.state.cards, ...next.state.cards].map(card => card.word)).size, 50);
  assert.equal((await sync(host)).room.code, root.code);
  for (const actor of [master, other, c]) {
    const board = (await sync(actor)).board;
    if (board.state.players[board.state.viewer.seat].team !== next.state.team)
      await play(actor, board, { type: "word-team", team: next.state.team });
  }
  await play(master, (await sync(master)).board, { type: "word-master", claim: true });
  await play(other, (await sync(other)).board, { type: "word-master", claim: true });
  const twoMasters = (await sync(master)).board;
  const simultaneousClues = await Promise.allSettled([master, other].map((actor, index) =>
    play(actor, twoMasters, { type: "word-clue", turn: 1, clue: { word: index ? "Afinidade" : "Conexões", quantity: 2 } })));
  assert.equal(simultaneousClues.filter(result => result.status === "fulfilled").length, 1);
  await assert.rejects(play(c, (await sync(c)).board, { type: "word-master", claim: true }), { code: "NOT_YOUR_TURN" });
  await operation(master, "leave");
  await play(c, (await sync(c)).board, { type: "word-master", claim: true });
  assert.ok((await sync(c)).board.state.cards.every(card => card.identity !== null));
  await pool.query("update game_matches set state=jsonb_set(state,'{guessDeadline}','1'),updated_at=now()-interval '1 second' where id=$1", [next.id]);
  await advanceDeferredMatches(pool);
  const expired = (await sync(host)).board;
  assert.equal(expired.state.phase, "clue");
  assert.equal(expired.state.round, 2);
  assert.equal(expired.state.guessDeadline, null);
  const expectedVersion = (await sync(host)).room.version;
  await assert.rejects(operation(c, "reset-board", { expectedVersion }), { code: "HOST_ONLY" });
  await operation(host, "reset-board", { expectedVersion });
  const reset = await sync(c);
  assert.equal(reset.room.code, root.code);
  assert.equal(reset.board.id, next.id);
  assert.equal(reset.board.status, "abandoned");
  assert.ok(reset.board.state.cards.every(card => card.identity === null));
  assert.ok(reset.room.participants.some(person => person.userId === c[0]));
  await operation(c, "choose-team", { team: null });
  await assert.rejects(play(c, expired, { type: "word-team", team }), { code: "VERSION_CONFLICT" });
  await start();
  const restarted = (await sync(c)).board;
  assert.notEqual(restarted.id, next.id);
  assert.equal(restarted.state.players[restarted.state.viewer.seat].team, null);
  await operation(host, "close", { expectedVersion: (await sync(host)).room.version });
  await assert.rejects(sync(c), { code: "NOT_FOUND" });
  assert.equal((await readOwnMatchReplay(pool, c[0], ended.code, 0, 100)).match.status, "finished");
}
test("sala contínua, permissões atômicas, espectadores, replays e reinício", async t => checkContinuousRoom(await connection(t)));

export async function checkWordBank(pool) {
  const [admin, author, voter, voter2] = await Promise.all([account(pool, "admin"), account(pool), account(pool), account(pool)]);
  const read = (q, mine = "0") => readWordBank(pool, author[0], { q, offset: 0, mine });
  const original = (await read("")).settings;
  const config = settings => manageWordBank(pool, ...admin, { type: "settings", settings });
  await config({ minimumVotes: 2, approvalPercent: 100 });
  try {
    await submitWordSuggestion(pool, ...author, { kind: "add", word: "Ritmo Cósmico" });
    await assert.rejects(submitWordSuggestion(pool, ...voter, { kind: "add", word: "RITMO COSMICO" }), { code: "SUGGESTION_EXISTS" });
    const item = (await read("ritmo cosmico", "1")).suggestions[0];
    assert.equal(item.word, "Ritmo Cósmico");
    assert.equal(item.mine, true);
    await Promise.all([voteOnWord(pool, ...voter, item.id, 1), voteOnWord(pool, ...voter, item.id, -1)]);
    assert.equal((await read("ritmo cosmico")).suggestions[0].positive + (await read("ritmo cosmico")).suggestions[0].negative, 1);
    await voteOnWord(pool, ...voter, item.id, 0);
    assert.equal((await readWordVotes(pool, item.id)).length, 0);
    await voteOnWord(pool, ...voter, item.id, -1);
    await voteOnWord(pool, ...voter2, item.id, 1);
    assert.equal((await read("ritmo cosmico")).suggestions[0].status, "pending");
    await voteOnWord(pool, ...voter, item.id, 1);
    const approved = await read("ritmo cosmico");
    assert.equal(approved.suggestions[0].status, "approved");
    assert.equal(approved.words[0].word, "Ritmo Cósmico");
    await assert.rejects(voteOnWord(pool, ...voter, item.id, 0), { code: "VOTE_CLOSED" });
    await assert.rejects(submitWordSuggestion(pool, ...voter, { kind: "add", word: "ritmo cosmico" }), { code: "WORD_EXISTS" });
    await submitWordSuggestion(pool, ...author, { kind: "remove", wordId: approved.words[0].id });
    const removal = (await read("ritmo cosmico")).suggestions[0];
    await manageWordBank(pool, ...admin, { type: "moderate", status: "approved", id: removal.id });
    assert.equal((await read("ritmo cosmico")).words.length, 0);
    await assert.rejects(submitWordSuggestion(pool, ...author, { kind: "add", word: "Ritmo Cósmico" }), { code: "SUGGESTION_EXISTS" });
    await submitWordSuggestion(pool, ...author, { kind: "add", word: "Teste Cósmico" });
    const flagged = (await read("teste cosmico", "1")).suggestions[0];
    await manageWordBank(pool, ...admin, { type: "moderate", status: "moderated", id: flagged.id });
    assert.equal((await read("teste cosmico", "1")).suggestions[0].status, "moderated");
    await assert.rejects(submitWordSuggestion(pool, ...voter, { kind: "add", word: "TESTE COSMICO" }), { code: "SUGGESTION_EXISTS" });
    await submitWordSuggestion(pool, ...author, { kind: "add", word: "Teste Rejeitado" });
    const rejected = (await read("teste rejeitado", "1")).suggestions[0];
    await manageWordBank(pool, ...admin, { type: "moderate", status: "rejected", id: rejected.id });
    await assert.rejects(submitWordSuggestion(pool, ...voter, { kind: "add", word: "teste rejeitado" }), { code: "SUGGESTION_EXISTS" });
    assert.equal((await readWordBank(pool, voter[0], { q: "teste cosmico", offset: 0, mine: "0" })).suggestions.some(row => row.id === flagged.id), false);
  } finally { await config(original); }
}
test("comunidade, um voto por conta, aprovação automática e moderação", async t => checkWordBank(await connection(t)));

test("Beta grátis abre rodadas com conta comum e preserva o replay separado", async t => {
  const pool = await connection(t);
  const host = await account(pool);
  const guest = await account(pool);
  const lateGuest = await account(pool);
  for (const [game, options] of [
    ["dixit", { mode: "social" }],
    ["solo", { mode: "single" }],
    ["skull", { mode: "skull" }],
    ["codenames", { mode: "codenames", name: "Sala Beta" }],
  ]) {
    await assert.rejects(createMatch(pool, ...host, {
      requestId: randomUUID(), game, options, capacity: 3, entryAmount: 5,
    }), { code: "ECONOMY_UNAVAILABLE" });
  }

  const input = { requestId: randomUUID(), game: "codenames", capacity: 12, options: { mode: "codenames", name: "Sala Beta" } };
  const room = await createMatch(pool, ...host, input);
  assert.equal(room.beta, true);
  assert.equal(room.development, false);
  assert.deepEqual(await createMatch(pool, ...host, input), room);
  assert.ok((await listLobbies(pool, null)).continuousRooms.some(item => item.room.id === room.id));

  const operate = (actor, kind, values = {}) => lobbyAction(pool, ...actor, room.code, kind, { commandId: randomUUID(), ...values });
  const current = () => getRoomSync(pool, host[0], room.code);
  await operate(host, "choose-team", { team: "brand" });
  await operate(guest, "choose-team", { team: "secondary" });
  await operate(host, "start", { expectedVersion: (await current()).room.version, masterSlots: 1 });
  const board = (await current()).board;
  assert.equal(board.beta, true);
  await assert.rejects(getRoomSync(pool, lateGuest[0], board.code), { code: "NOT_FOUND" });
  await operate(lateGuest, "choose-team", { team: "brand" });
  await operate(host, "reset-board", { expectedVersion: (await current()).room.version });

  const replay = await readOwnMatchReplay(pool, lateGuest[0], board.code, 0, 100);
  assert.equal(replay.match.beta, true);
  assert.equal(replay.match.development, false);
  assert.equal(replay.match.validForStats, null);
  assert.ok(replay.frames.every(frame => frame.state.viewer === null && frame.state.cards.every(card => card.identity === null)));
  const filters = { status: "all", q: board.code, offset: 0, limit: 20 };
  assert.equal((await readGameHistory(pool, replay.match.gameId, { ...filters, source: "official" })).items.length, 0);
  assert.equal((await readGameHistory(pool, replay.match.gameId, { ...filters, source: "development" })).items.length, 0);
  assert.equal((await readGameHistory(pool, replay.match.gameId, { ...filters, source: "beta" })).items[0]?.id, board.id);
  assert.equal((await pool.query("select valid_for_stats from game_match_archives where id=$1", [board.id])).rows[0].valid_for_stats, false);
  await assert.rejects(pool.query("update game_matches set entry_amount=5 where id=$1", [room.id]), { constraint: "beta_economy" });
  await operate(host, "close", { expectedVersion: (await current()).room.version });
});
