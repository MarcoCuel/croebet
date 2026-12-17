import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { spyfallLocationImportSchema } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { readMatchReplay } from "../../dist/modules/admin/match-history.js";
import { importSpyfallLocations, readSpyfallLocations, saveSpyfallLocation } from "../../dist/modules/games/spyfall/catalog.js";
import {
  addLocalSpyfallPlayer, advanceDeferredMatches, commandMatch, createMatch, endTest, getRoomSync, inviteLobbyPlayer, listLobbies, listPersonalMatches, lobbyAction, readSpyfallCard,
} from "../../dist/modules/matches/service.js";

test("Spyfall persiste sala mista com cartas por sessão, host transferível e revanche arquivada", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure TEST_DATABASE_URL exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");

  async function session(user) {
    const hash = tokenHash(randomUUID());
    await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [hash, user]);
    return [user, hash];
  }
  async function account(role) {
    const name = `Spy_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    const { rows: [{ id }] } = await pool.query(
      "insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id", [name, role],
    );
    return session(id);
  }
  const host = await account("admin");
  const remote = await account("user");
  const observer = await account("user");
  const otherSession = await session(host[0]);
  const lobby = await createMatch(pool, ...host, {
    requestId: randomUUID(), game: "spyfall", capacity: 4, development: true, options: { mode: "investigation" },
  });
  const lobbyMove = (actor, kind, expectedVersion, commandId = randomUUID()) =>
    lobbyAction(pool, ...actor, lobby.code, kind, { expectedVersion, commandId });
  await addLocalSpyfallPlayer(pool, ...host, lobby.code, { commandId: randomUUID(), name: "Local um" });
  await addLocalSpyfallPlayer(pool, ...host, lobby.code, { commandId: randomUUID(), name: "Local dois" });
  await assert.rejects(lobbyMove(remote, "join"), { code: "NOT_FOUND" });
  await inviteLobbyPlayer(pool, ...host, lobby.code, remote[0]);
  await lobbyMove(remote, "join");
  const read = async ([actor, hash], afterVersion = 0) => (await getRoomSync(pool, actor, lobby.code, afterVersion, hash)).room;
  const { rows: [{ game_id }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
  const saveLocation = input => saveSpyfallLocation(pool, ...host, game_id, input);
  assert.deepEqual(await readSpyfallLocations(pool, game_id), []);
  const version = (await read(host)).version;
  await assert.rejects(lobbyMove(host, "start", version), { code: "SPYFALL_LOCATIONS_TOO_FEW" });
  for (const name of ["Estação de teste", "Mirante de teste"]) {
    await saveLocation({ action: "create", name, imageUrl: null, active: true, identities: ["visitante"] });
  }
  const started = await lobbyMove(host, "start", (await read(host)).version);
  assert.equal(started.state.identity, null);
  const locations = await readSpyfallLocations(pool, game_id);
  assert.equal(locations.length, 2);
  assert.deepEqual(started.state.locations, locations.map(location => location.name));
  assert.ok(started.state.locationCards.every(location => !("identities" in location)));
  assert.ok(locations.every(location => !("icon" in location)));
  const newLocation = { name: "Oficina de mapas", imageUrl: null, active: false, identities: ["cartógrafa"] };
  const batch = spyfallLocationImportSchema.parse([
    { name: " estação de teste ", identities: ["guia"] },
    newLocation,
    { name: "oficina de mapas", identities: ["guia"] },
    { name: "Local com imagem indisponível", identities: ["guia"], imageUrl: `/api/v1/media/${randomUUID()}.webp` },
  ]);
  await assert.rejects(importSpyfallLocations(pool, ...remote, game_id, batch), { code: "NOT_FOUND" });
  const imported = await importSpyfallLocations(pool, ...host, game_id, batch);
  assert.deepEqual(imported.imported, [newLocation.name]);
  assert.deepEqual(imported.ignored, ["estação de teste", "oficina de mapas"]);
  assert.deepEqual(imported.errors.map(error => error.name), ["Local com imagem indisponível"]);
  assert.deepEqual(imported.locations.slice(0, 2), locations);
  const candidate = imported.locations.find(location => location.name === newLocation.name);
  assert.equal(candidate.imageUrl, null);
  assert.deepEqual(candidate.identities, newLocation.identities);
  assert.equal(candidate.active, false);
  const { id: locationId, version: locationVersion } = candidate;
  const update = { action: "update", id: locationId, version: locationVersion, ...newLocation, active: true };
  await assert.rejects(saveSpyfallLocation(pool, ...remote, game_id, update), { code: "NOT_FOUND" });
  await saveLocation(update);
  await assert.rejects(saveLocation(update), { code: "VERSION_CONFLICT" });
  assert.deepEqual((await read(host)).state.locationCards, started.state.locationCards);
  const withLocals = await read(host);
  const [localOne, localTwo] = withLocals.state.localSeats;
  const remoteSeat = withLocals.participants.find(person => person.userId === remote[0]).seat;
  assert.equal(withLocals.state.identity, null);
  assert.equal((await read(remote)).state.identity.seat, remoteSeat);
  assert.equal((await read(otherSession)).state.localSeats, undefined);
  assert.equal((await read(otherSession)).state.identity.seat, 0);
  await assert.rejects(read(observer), { code: "NOT_FOUND" });
  const identity = actor => readSpyfallCard(pool, ...actor, lobby.code, { matchId: withLocals.id, seat: localOne });
  assert.deepEqual(await identity(host), await identity(host));
  await assert.rejects(identity(otherSession), { code: "NOT_FOUND" });
  await assert.rejects(identity(remote), { code: "NOT_FOUND" });

  const command = (actor, action, version, commandId = randomUUID()) =>
    commandMatch(pool, ...actor, lobby.code, { commandId, expectedVersion: version, action });
  const control = (control) => ({ type: "spyfall-control", control });
  await assert.rejects(command(remote, control("start-timer"), started.version), { code: "HOST_ONLY" });
  await command(host, { type: "spyfall-transfer", target: remoteSeat }, started.version);
  let room = await read(host);
  assert.equal(room.hostId, remote[0]);
  await assert.rejects(command(host, control("start-timer"), room.version), { code: "HOST_ONLY" });
  await command(remote, control("start-timer"), room.version);
  room = await read(remote);
  assert.equal(room.state.clock.status, "running");
  const accuse = { type: "spyfall-accuse", seat: localOne, target: 0 };
  await assert.rejects(command(otherSession, accuse, room.version), { code: "NOT_FOUND" });
  await command(host, accuse, room.version);
  room = await read(host);
  const vote = seat => ({ type: "spyfall-vote", seat, ballot: room.state.ballot.id, yes: false });
  await assert.rejects(command(otherSession, vote(localTwo), room.version), { code: "NOT_FOUND" });
  await command(host, vote(localTwo), room.version);
  assert.equal((await read(host)).state.localVoted.includes(localTwo), true);
  await assert.rejects(command(host, vote(localTwo), room.version), { code: "VERSION_CONFLICT" });
  await command(remote, vote(remoteSeat), room.version);
  room = await read(remote);
  assert.equal(room.state.ballot, null);
  assert.equal(room.state.clock.status, "running");

  await pool.query("update game_matches set state=jsonb_set(state,'{deadline}','1'),updated_at=now()-interval '5 seconds' where id=$1", [room.id]);
  await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
  room = await read(remote);
  assert.equal(room.status, "finished");
  assert.equal(room.state.reveal.winner, "spies");
  assert.deepEqual(room.state.reveal.points, room.state.reveal.roles.map(role => role === null ? 2 : 0));
  const replay = await readMatchReplay(pool, game_id, room.id, 0, 100);
  assert.deepEqual(replay.match.players.map(player => player.score), room.state.reveal.points);
  assert.equal(replay.frames.filter(frame => frame.state.reveal).length, 1);
  assert.ok(replay.frames.every(frame => frame.state.identity === null && !("localSeats" in frame.state)));
  assert.ok(replay.match.players.filter(person => person.userId === null).length === 2);

  const requestId = randomUUID();
  await assert.rejects(lobbyMove(host, "start", room.version), { code: "HOST_ONLY" });
  await Promise.all([lobbyMove(remote, "start", room.version, requestId), lobbyMove(remote, "start", room.version, requestId)]);
  const rematch = await read(host, room.version);
  assert.equal(rematch.code, room.code);
  assert.notEqual(rematch.id, room.id);
  assert.equal(rematch.state.clock.status, "ready");
  assert.equal(rematch.state.localSeats.length, 2);
  assert.equal(rematch.state.reveal, null);
  assert.equal(rematch.participants.length, 4);
  assert.ok(rematch.state.locationCards.some(location => location.id === locationId));
  await saveLocation({ action: "delete", id: locationId, version: locationVersion + 1 });
  for (const { id, version } of locations) await saveLocation({ action: "delete", id, version });
  assert.deepEqual(await readSpyfallLocations(pool, game_id), []);
  assert.deepEqual((await read(host)).state.locationCards, rematch.state.locationCards);
  assert.equal((await listLobbies(pool, host[0])).testMatches.find(match => match.code === lobby.code).id, rematch.id);
  assert.ok((await listPersonalMatches(pool, host[0])).items.some(match => match.code === lobby.code && match.status === "playing"));
  assert.equal((await pool.query("select count(*)::int n from game_matches where continuous_room_id=$1", [room.id])).rows[0].n, 1);

  const cancel = (actor, expectedVersion, commandId = randomUUID()) =>
    endTest(pool, ...actor, lobby.code, { commandId, expectedVersion });
  await assert.rejects(cancel(host, rematch.version), { code: "NOT_FOUND" });
  const hostSeat = rematch.participants.find(person => person.userId === host[0]).seat;
  await command(remote, { type: "spyfall-transfer", target: hostSeat }, rematch.version);
  const current = await read(host);
  await assert.rejects(command(host, control("cancel"), current.version), { code: "ACTION_UNAVAILABLE" });
  await assert.rejects(cancel(host, room.version), { code: "VERSION_CONFLICT" });
  const cancelId = randomUUID();
  await cancel(host, current.version, cancelId);
  await cancel(host, current.version, cancelId);
  const abandoned = await read(remote);
  assert.equal(abandoned.id, rematch.id);
  assert.equal(abandoned.status, "abandoned");
  assert.equal(abandoned.state.reveal, null);
  assert.equal(abandoned.state.identity, null);
  assert.ok(!(await listPersonalMatches(pool, host[0])).items.some(match => match.code === lobby.code));
  assert.equal((await readMatchReplay(pool, game_id, room.id, 0, 100)).finalState.reveal.location, replay.finalState.reveal.location);
});
