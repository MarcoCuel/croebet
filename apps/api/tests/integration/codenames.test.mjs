import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createDatabase } from "../../dist/db/client.js";
import { readMatchReplay, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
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
  const host = await account(pool, "admin");
  const [a, b, c, d] = await Promise.all(Array.from({ length: 4 }, () => account(pool)));
  const input = { requestId: randomUUID(), development: true, game: "codenames", capacity: 12, options: { mode: "codenames", name: "Mesa contínua" } };
  await assert.rejects(createMatch(pool, ...host, { ...input, development: false }), { code: "DEVELOPMENT_ONLY" });
  await assert.rejects(createMatch(pool, ...a, input), { code: "ADMIN_ONLY" });
  const root = await createMatch(pool, ...host, input);
  const sync = actor => getRoomSync(pool, actor[0], root.code);
  const operation = (actor, kind, values = {}) => lobbyAction(pool, ...actor, root.code, kind, { commandId: randomUUID(), ...values });
  const start = async (masterSlots = 1, guessSeconds = null) => operation(host, "start", { expectedVersion: (await sync(host)).room.version, masterSlots, guessSeconds });
  assert.equal((await sync(a)).board, null);
  await assert.rejects(operation(a, "choose-team", { team: "brand" }), { code: "NOT_A_PARTICIPANT" });
  await operation(host, "choose-team", { team: "secondary" });
  assert.equal((await sync(a)).room.options.teamChoices[host[0]], "secondary");
  await start();
  const fresh = (await sync(host)).board;
  const play = (actor, board, fields) => commandMatch(pool, ...actor, board.code, {
    commandId: randomUUID(), expectedVersion: board.version, action: { game: "codenames", ...fields },
  });
  assert.equal(fresh.state.players[fresh.state.viewer.seat].team, "secondary");
  assert.equal((await sync(host)).room.options.teamChoices, undefined);
  await play(host, fresh, { type: "word-team", team: null });
  assert.equal(fresh.status, "playing");
  assert.equal((await listLobbies(pool, c[0])).continuousRooms.find(item => item.room.id === root.id)?.boardStatus, "playing");
  assert.ok(fresh.state.cards.every(card => card.identity === null));
  assert.equal((await sync(c)).board.state.viewer, null);
  await assert.rejects(getRoomSync(pool, null, root.code), { code: "NOT_FOUND" });
  await assert.rejects(getRoomSync(pool, c[0], fresh.code), { code: "NOT_FOUND" });
  await Promise.all([operation(a, "join"), operation(b, "join"), operation(c, "join"), operation(d, "join")]);
  for (const actor of [a, b, c, d]) await play(actor, (await sync(actor)).board, { type: "word-team", team: fresh.state.team });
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

  await operation(master, "leave");
  await operation(master, "join");
  assert.equal((await sync(master)).board.state.viewer.exposed, true);
  const team = fresh.state.team;
  await play(master, (await sync(master)).board, { type: "word-team", team: team === "brand" ? "secondary" : "brand" });
  await play(master, (await sync(master)).board, { type: "word-team", team });
  await play(other, (await sync(other)).board, { type: "word-master", claim: true });
  const clueBoard = (await sync(other)).board;
  const clue = { type: "word-clue", turn: 1, clue: { word: "Cartografia", quantity: "unlimited" } };
  const clues = await Promise.allSettled([play(other, clueBoard, clue), play(other, clueBoard, { ...clue, clue: { ...clue.clue, word: "Sutileza" } })]);
  assert.equal(clues.filter(item => item.status === "fulfilled").length, 1);
  const now = (await sync(other)).board;
  const cells = now.state.cards.flatMap((card, cell) => card.identity === team ? [cell] : []);
  await assert.rejects(play(master, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[0] }), { code: "NOT_YOUR_TURN" });
  await play(c, now, { type: "word-signal", turn: 1, cell: cells[0] });
  assert.equal((await sync(d)).board.state.cards[cells[0]].signals.length, 1);
  assert.ok((await sync(host)).board.state.cards.every(card => !card.signals.length));
  const guesses = await Promise.allSettled([
    play(c, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[0] }),
    play(d, now, { type: "word-guess", turn: 1, guess: 0, cell: cells[1] }),
  ]);
  assert.equal(guesses.filter(item => item.status === "fulfilled").length, 1);
  const current = (await sync(other)).board;
  assert.equal(current.state.cards.filter(card => card.revealed).length, 1);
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
  const oldSeat = twoMasters.state.viewer.seat;
  await pool.query("update game_matches set state=jsonb_set(state,array['players',$2::text,'grantedAt'],to_jsonb(1)) where id=$1", [next.id, oldSeat]);
  const replacement = await sync(c);
  await play(c, replacement.board, { type: "word-master", claim: true });
  const former = (await sync(master)).board.state;
  assert.equal(former.viewer.exposed, true);
  assert.ok(former.cards.every(card => card.identity === null));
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
    await submitWordSuggestion(pool, ...author, { kind: "add", word: "Ritmo Cósmico" });
    const flagged = (await read("ritmo cosmico", "1")).suggestions[0];
    await manageWordBank(pool, ...admin, { type: "moderate", status: "moderated", id: flagged.id });
    assert.equal((await read("ritmo cosmico", "1")).suggestions[0].status, "moderated");
    assert.equal((await readWordBank(pool, voter[0], { q: "ritmo cosmico", offset: 0, mine: "0" })).suggestions.some(row => row.id === flagged.id), false);
  } finally { await config(original); }
}
test("comunidade, um voto por conta, aprovação automática e moderação", async t => checkWordBank(await connection(t)));
