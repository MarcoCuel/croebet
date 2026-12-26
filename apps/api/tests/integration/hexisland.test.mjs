import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { generateBoard, legalSettlementVertices } from "@croebet/shared/hexisland";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { readMatchReplay, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
import { changeCasualSeat, commandMatch, createMatch, getRoomSync, inviteLobbyPlayer, lobbyAction } from "../../dist/modules/matches/service.js";

async function account(pool, role) {
  const name = `Hex_${randomUUID().slice(0, 8)}`;
  const { rows: [{ id }] } = await pool.query(
    "insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id", [name, role],
  );
  const session = tokenHash(randomUUID());
  await pool.query(
    "insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",
    [session, id],
  );
  return [id, session];
}

test("HEXISLAND uses the native lobby, idempotent commands, rejoin and private projections", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Use um banco exclusivo de teste");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const host = await account(pool, "admin");
  const guest = await account(pool, "user");
  const input = { requestId: randomUUID(), game: "hexisland", capacity: 2, options: { mode: "hexisland" } };
  await assert.rejects(createMatch(pool, ...host, { ...input, development: false }), { code: "CASUAL_ONLY" });
  const lobby = await createMatch(pool, ...host, { ...input, development: true });
  await inviteLobbyPlayer(pool, ...host, lobby.code, guest[0]);
  await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
  for (const [userId] of [host, guest])
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, userId]);
  const read = (person, version = 0) => getRoomSync(pool, person[0], lobby.code, version);
  await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: (await read(host)).room.version });
  const { room } = await read(host);
  const actorId = room.participants.find(person => person.seat === room.state.turn).userId;
  const actor = actorId === host[0] ? host : guest;
  const other = actor === host ? guest : host;
  const board = generateBoard(room.state.boardSeed);
  const vertex = legalSettlementVertices({ ...room.state, board }, String(room.state.turn), true)[0];
  const inputCommand = {
    commandId: randomUUID(), expectedVersion: room.version,
    action: { type: "hexisland-move", move: { type: "buildSettlement", vertex } },
  };
  await assert.rejects(commandMatch(pool, ...other, lobby.code, inputCommand), { code: "NOT_YOUR_TURN" });
  assert.deepEqual(await commandMatch(pool, ...actor, lobby.code, inputCommand), { ok: true });
  assert.deepEqual(await commandMatch(pool, ...actor, lobby.code, inputCommand), { ok: true });
  const reconnect = await read(actor, room.version);
  assert.equal(reconnect.room.version, room.version + 1);
  assert.equal(reconnect.reset, true);
  assert.deepEqual(reconnect.frames, []);
  assert.equal(reconnect.room.state.buildings[vertex].owner, String(room.state.turn));
  const historyEntry = { type: "piece", player: room.state.turn, piece: "settlement" };
  assert.deepEqual(reconnect.room.state.log.at(-1), historyEntry);
  assert.ok(reconnect.room.state.players[room.state.turn].resources);
  assert.equal((await read(other)).room.state.players[room.state.turn].resources, null);
  await assert.rejects(getRoomSync(pool, null, lobby.code), { code: "NOT_FOUND" });
  const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
  const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
  assert.equal(replay.frames.length, 2);
  assert.deepEqual(replay.frames.at(-1).state.log.at(-1), historyEntry);
  assert.ok(replay.frames.every(frame => frame.state.viewer === null && frame.state.players.every(player => player.resources === null)));
});

test("HEXISLAND Casual protege a mão local e aplica dificuldade por vaga", async t => {
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const host = await account(pool, "user");
  const lobby = await createMatch(pool, ...host, { requestId: randomUUID(), casual: true, game: "hexisland", capacity: 4, options: { mode: "hexisland" } });
  let current = lobby;
  for (const settings of [{ kind: "guest", name: "Lia" }, { kind: "bot", name: "Nina", difficulty: "easy" }, { kind: "bot", name: "Atlas", difficulty: "hard" }])
    current = await changeCasualSeat(pool, ...host, lobby.code,
      { commandId: randomUUID(), expectedVersion: current.version, change: { type: "add", settings } });
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, host[0]]);
  const started = await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: current.version });
  const { rows: [{ state }] } = await pool.query("select state from game_matches where id=$1", [lobby.id]);
  assert.deepEqual(state.difficulties, [null, null, "easy", "hard"]);
  assert.deepEqual((await getRoomSync(pool, host[0], lobby.code, 0, host[1])).room.controlledSeats, [0, 1]);
  const publicRoom = (await getRoomSync(pool, null, lobby.code)).room;
  assert.ok(publicRoom.state.players.every(player => player.resources === null && player.devCards === null));
  assert.equal((await getRoomSync(pool, host[0], lobby.code)).room.state.players[1].resources, null);
  await commandMatch(pool, ...host, lobby.code, { commandId: randomUUID(), expectedVersion: started.version }, true);
  const replay = await readOwnMatchReplay(pool, host[0], lobby.code, 0, 100);
  assert.equal(replay.match.status, "abandoned");
  assert.equal(replay.match.casual, true);
  assert.ok(replay.frames.every(frame => frame.state.viewer === null && frame.state.players.every(player => player.resources === null)));
});
