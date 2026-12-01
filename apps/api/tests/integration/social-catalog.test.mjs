import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { gameDefinitions, socialIds } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { readMatchReplay } from "../../dist/modules/admin/match-history.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { gameDriver } from "../../dist/modules/games/registry.js";
import { validateDeploymentMatches } from "../../dist/modules/matches/deployment.js";
import { advanceDeferredMatches, commandMatch, createMatch, getRoomSync, inviteLobbyPlayer, lobbyAction } from "../../dist/modules/matches/service.js";

async function participant(pool, role) {
  const name = "Mesa_" + randomUUID().replaceAll("-", "").slice(0, 12);
  const { rows: [{ id }] } = await pool.query("insert into users (username, display_name, password_hash, role) values ($1,$1,'test',$2) returning id", [name, role]);
  const session = tokenHash(randomUUID());
  await pool.query("insert into sessions (token_hash,user_id,expires_at,idle_expires_at) values ($1,$2,now()+interval '1 day',now()+interval '1 day')", [session, id]);
  return [id, session];
}

for (const game of socialIds) test(`PostgreSQL ${game}: convites, decisões privadas, conclusão e replay de teste`, async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");

  const definition = gameDefinitions[game];
  const host = await participant(pool, "admin");
  const invited = await Promise.all(Array.from({ length: definition.minPlayers - 1 }, () => participant(pool, "user")));
  const actors = [host, ...invited];
  const input = { game, requestId: randomUUID(), capacity: actors.length, options: definition.defaults, development: true };
  await assert.rejects(createMatch(pool, ...host, { ...input, development: false }), { code: "DEVELOPMENT_ONLY" });
  await assert.rejects(createMatch(pool, ...host, { ...input, entryAmount: 5 }), { code: "TEST_ECONOMY" });
  await assert.rejects(createMatch(pool, ...invited[0], input), { code: "ADMIN_ONLY" });
  const lobby = await createMatch(pool, ...host, input);
  await assert.rejects(lobbyAction(pool, ...invited[0], lobby.code, "join", { commandId: randomUUID() }), { code: "NOT_FOUND" });
  for (const account of invited) {
    await inviteLobbyPlayer(pool, ...host, lobby.code, account[0]);
    await lobbyAction(pool, ...account, lobby.code, "join", { commandId: randomUUID() });
  }
  for (const [id] of actors) {
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values ($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, id]);
  }

  const { room: ready } = await getRoomSync(pool, host[0], lobby.code);
  const started = await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: ready.version });
  assert.deepEqual(started.state.notes, []);
  assert.deepEqual(started.state.hand, []);
  assert.deepEqual(started.state.choices, []);
  await assert.rejects(getRoomSync(pool, null, lobby.code), { code: "NOT_FOUND" });
  assert.ok(await validateDeploymentMatches(pool) >= 1);

  const driver = gameDriver(game);
  if (game === "spyfall") {
    await pool.query("update game_matches set state=jsonb_set(state,'{until}',to_jsonb(1)),updated_at=now()-interval '2 seconds' where id=$1", [lobby.id]);
    await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
    const { room } = await getRoomSync(pool, host[0], lobby.code);
    assert.equal(room.state.phase, "final");
    assert.equal(room.version, started.version + 1);
  }
  for (let step = 0; step < 600; step++) {
    const { rows: [{ state, version }] } = await pool.query("select state,version from game_matches where id=$1", [lobby.id]);
    if (driver.finished(state)) break;
    const seat = state.turn;
    const sync = await getRoomSync(pool, actors[seat][0], lobby.code, started.version);
    assert.equal(sync.reset, true);
    assert.deepEqual(sync.frames, []);
    if (game === "coup" && driver.automatic(state)) {
      assert.deepEqual(sync.room.state.choices, []);
      await pool.query("update game_matches set updated_at=now()-interval '2 seconds' where id=$1", [lobby.id]);
      await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
      const { room } = await getRoomSync(pool, actors[seat][0], lobby.code);
      assert.equal(room.version, version + 1);
      continue;
    }
    assert.ok(sync.room.state.choices.length > 0);
    const simulated = structuredClone(state);
    simulated.players[seat].kind = "normal";
    const action = driver.automatic(simulated);
    assert.ok(action);
    const command = { action, commandId: randomUUID(), expectedVersion: version };
    if (!step) await assert.rejects(commandMatch(pool, ...actors[(seat + 1) % actors.length], lobby.code, command), { code: "NOT_YOUR_TURN" });
    assert.deepEqual(await commandMatch(pool, ...actors[seat], lobby.code, command), { ok: true });
    if (!step) assert.deepEqual(await commandMatch(pool, ...actors[seat], lobby.code, command), { ok: true });
  }
  const { room: finished } = await getRoomSync(pool, host[0], lobby.code);
  assert.equal(finished.status, "finished");
  const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
  assert.equal((await pool.query("select 1 from game_match_archives where id=$1", [lobby.id])).rowCount, 0);
  const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
  assert.equal(replay.match.game, game);
  assert.equal(replay.match.development, true);
  assert.equal(replay.match.rulesVersion, driver.rulesVersion);
  assert.equal(replay.finalState.phase, "over");
  assert.ok(replay.frames.length >= 2);
  for (const { action, state } of replay.frames) {
    assert.ok(["start", "step"].includes(action.type));
    assert.deepEqual(state.notes, []);
    assert.deepEqual(state.hand, []);
    assert.deepEqual(state.choices, []);
  }
});
