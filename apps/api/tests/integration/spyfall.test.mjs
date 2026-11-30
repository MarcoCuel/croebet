import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { readMatchReplay } from "../../dist/modules/admin/match-history.js";
import {
  advanceDeferredMatches, commandMatch, createMatch, getRoomSync, inviteLobbyPlayer, lobbyAction,
} from "../../dist/modules/matches/service.js";

test("PostgreSQL Spyfall v1 preserva escolhas lacradas em concorrência, retomada e replay", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure TEST_DATABASE_URL exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const { rows: [catalog] } = await pool.query("select slug,module_id,name from games where module_id='spyfall'");
  assert.deepEqual(catalog, { slug: "spyfall", module_id: "spyfall", name: "Spyfall" });

  const accounts = [];
  for (const role of ["admin", "user", "user", "user"]) {
    const name = `Signal_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const { rows: [{ id }] } = await pool.query(
      "insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id", [name, role],
    );
    const session = tokenHash(randomUUID());
    await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [session, id]);
    accounts.push([id, session]);
  }
  const [host, first, second, outsider] = accounts;
  const input = { requestId: randomUUID(), game: "spyfall", capacity: 3, options: { mode: "investigation", brutal: false }, development: true };
  await assert.rejects(createMatch(pool, ...host, { ...input, development: false }), { code: "DEVELOPMENT_ONLY" });
  await assert.rejects(createMatch(pool, ...first, input), { code: "ADMIN_ONLY" });
  const lobby = await createMatch(pool, ...host, input);
  assert.equal(lobby.rulesVersion, 2);
  // Simulate a lobby that was already open before the release.
  await pool.query("update game_matches set rules_version=1, options=$2 where id=$1", [lobby.id, { mode: "standard", phaseSeconds: "60" }]);
  const start = version => lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: version });
  await assert.rejects(start(lobby.version), { code: "NOT_ENOUGH_PLAYERS" });
  for (const [id, session] of [first, second]) {
    await inviteLobbyPlayer(pool, ...host, lobby.code, id);
    await lobbyAction(pool, id, session, lobby.code, "join", { commandId: randomUUID() });
  }
  for (const [id] of [host, first, second]) {
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, id]);
  }
  let room = (await getRoomSync(pool, host[0], lobby.code)).room;
  const publicStart = await start(room.version);
  assert.equal(publicStart.state.briefing, null);
  await assert.rejects(getRoomSync(pool, outsider[0], lobby.code), { code: "NOT_FOUND" });
  await assert.rejects(getRoomSync(pool, null, lobby.code), { code: "NOT_FOUND" });
  const views = await Promise.all([host, first, second].map(([id]) => getRoomSync(pool, id, lobby.code)));
  assert.equal(views.filter(({ room }) => room.state.briefing?.faction === "infiltrators").length, 1);
  assert.ok(views.every(({ room }) => room.state.briefing.protocol !== null || room.state.briefing.faction === "infiltrators"));
  const commands = views.map(view => ({ commandId: randomUUID(), expectedVersion: view.room.version, action: view.room.state.legalActions[0] }));
  const submit = index => commandMatch(pool, ...accounts[index], lobby.code, commands[index]);
  assert.deepEqual(await Promise.all([submit(0), submit(1), submit(0)]), [{ ok: true }, { ok: true }, { ok: true }]);
  room = (await getRoomSync(pool, host[0], lobby.code, publicStart.version)).room;
  assert.deepEqual(room.state.submissions, commands.slice(0, 2).map(command => command.action.seat).sort());
  assert.deepEqual(room.state.reports, []);
  assert.deepEqual(room.state.legalActions, []);
  assert.equal(room.version, publicStart.version + 2);
  await submit(2);
  room = (await getRoomSync(pool, host[0], lobby.code)).room;
  assert.equal(room.state.reports.length, 1);
  await assert.rejects(commandMatch(pool, ...host, lobby.code, { ...commands[0], commandId: randomUUID() }), { code: "VERSION_CONFLICT" });

  await commandMatch(pool, ...first, lobby.code, { commandId: randomUUID(), expectedVersion: room.version }, true);
  const resumed = await getRoomSync(pool, first[0], lobby.code, publicStart.version);
  assert.equal(resumed.reset, true);
  assert.deepEqual(resumed.frames, []);
  assert.equal(resumed.room.state.briefing, null);
  assert.deepEqual(resumed.room.state.legalActions, []);

  // Move the deadlines of the synthetic room into the past to exercise persisted automation.
  for (let stage = 0; stage < 3; stage++) {
    await pool.query("update game_matches set state=jsonb_set(state,'{deadline}',to_jsonb(1)),updated_at=now()-interval '1 second' where id=$1", [lobby.id]);
    await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
  }
  room = (await getRoomSync(pool, host[0], lobby.code)).room;
  assert.equal(room.status, "finished");
  assert.equal(room.state.verdict.crew + room.state.verdict.infiltrators, 5);
  const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
  const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
  assert.ok(replay.frames.length >= 8);
  assert.equal(replay.finalState.briefing, null);
  for (const { action, state } of replay.frames) {
    assert.ok(["start", "step", "replace"].includes(action.type));
    assert.equal(state.briefing, null);
    assert.deepEqual(state.legalActions, []);
    assert.equal("protocol" in state, false);
    if (state.stage !== "result") assert.equal(state.verdict, null);
  }
});
