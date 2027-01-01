import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { gameDefinitions } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { createMatch, lobbyAction, commandMatch, getRoomSync } from "../../dist/modules/matches/service.js";

test("PostgreSQL Sextou: escolha simultânea, sigilo, rascunho fora do replay e abandono", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure TEST_DATABASE_URL exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(async () => { await pool.query("update games set enabled=false where module_id='sextou'"); await pool.end(); });
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const { rows: catalog } = await pool.query("select slug,name,enabled from games where module_id='sextou'");
  assert.deepEqual(catalog.map(game => [game.slug, game.name]), [["sextou", "Sextou"]]);
  await pool.query("update games set enabled=true where module_id='sextou'");

  const accounts = [];
  for (let index = 0; index < 2; index++) {
    const name = "Sext_" + randomUUID().replaceAll("-", "").slice(0, 12), hash = tokenHash(randomUUID());
    const { rows: [{ id }] } = await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test','user') returning id", [name]);
    await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [hash, id]);
    accounts.push([id, hash]);
  }
  const lobby = await createMatch(pool, ...accounts[0], { requestId: randomUUID(), game: "sextou", capacity: 2,
    options: { ...gameDefinitions.sextou.defaults, seconds: "45" }, development: false, entryAmount: 0 });
  assert.equal(lobby.beta, true);
  const sync = async index => (await getRoomSync(pool, index === null ? null : accounts[index][0], lobby.code)).room;
  const send = (index, action, version) => commandMatch(pool, ...accounts[index], lobby.code, { commandId: randomUUID(), expectedVersion: version, action });
  await lobbyAction(pool, ...accounts[1], lobby.code, "join", { commandId: randomUUID() });
  for (const [user] of accounts) await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, user]);
  await lobbyAction(pool, ...accounts[0], lobby.code, "start", { commandId: randomUUID(), expectedVersion: (await sync(0)).version });

  const first = await sync(0), second = await sync(1);
  assert.deepEqual([first.state.phase, first.state.hand.length, second.state.hand.length], ["choose", 10, 10]);
  assert.ok(first.state.hand.every(card => !second.state.hand.includes(card)));
  assert.deepEqual((await sync(null)).state.hand, []);
  const pick = (index, card, confirm) => ({ type: "sextou-choose", seat: index, round: 1, turn: 1, card, confirm });
  const events = async () => (await pool.query("select event from game_match_events where match_id=$1 order by version", [lobby.id])).rows.map(row => row.event);
  const before = (await events()).length;
  await send(0, pick(0, first.state.hand[4], false), first.version);
  assert.equal((await events()).length, before, "marcar uma carta não entra no replay");
  assert.equal((await sync(0)).state.pick, first.state.hand[4]);
  assert.equal((await sync(1)).state.pick, null);
  const marked = (await sync(1)).version;
  await assert.rejects(send(1, pick(0, first.state.hand[0], true), marked), { code: "NOT_YOUR_TURN" });
  await assert.rejects(send(1, pick(1, first.state.hand[0], true), marked), { code: "NOT_YOUR_TURN" });

  // Both confirm from the same snapshot, as two browsers would.
  const snapshot = (await sync(0)).version;
  await Promise.all([send(0, pick(0, first.state.hand[4], true), snapshot), send(1, pick(1, second.state.hand[7], true), snapshot)]);
  const revealed = await sync(1);
  assert.equal(revealed.state.phase, "reveal");
  assert.deepEqual(revealed.state.plays.map(play => play.card), [first.state.hand[4], second.state.hand[7]].sort((a, b) => a - b));
  for (const event of await events()) {
    assert.deepEqual([event.state.hand, event.state.pick], [[], null]);
    assert.deepEqual(event.action, event.action.type === "start" ? event.action : { type: "step" });
  }

  await commandMatch(pool, ...accounts[0], lobby.code, { commandId: randomUUID(), expectedVersion: revealed.version }, true);
  const { rows: [stored] } = await pool.query("select state from game_matches where id=$1", [lobby.id]);
  assert.equal(stored.state.players[0].kind, "normal");
});
