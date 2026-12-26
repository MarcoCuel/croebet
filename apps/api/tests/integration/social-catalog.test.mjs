import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import Fastify from "fastify";
import { dixitMinimumCards, gameDefinitions, socialIds } from "@croebet/shared";
import { createDatabase } from "../../dist/db/client.js";
import { readMatchReplay, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
import { managementRoutes } from "../../dist/modules/admin/routes.js";
import { tokenHash } from "../../dist/modules/auth/security.js";
import { gameDriver } from "../../dist/modules/games/registry.js";
import { validateDeploymentMatches } from "../../dist/modules/matches/deployment.js";
import { advanceDeferredMatches, commandMatch, createMatch, getRoomSync, inviteLobbyPlayer, listLobbies, lobbyAction, stepTest } from "../../dist/modules/matches/service.js";
import { readDixitDeck, saveDixitDeck } from "../../dist/modules/games/dixit-deck.js";
import { deleteMediaBatch, readMedia, readMediaUsages } from "../../dist/modules/media/service.js";
import { readRanking } from "../../dist/modules/rankings/service.js";
import { transferCroins } from "../../dist/modules/wallet/service.js";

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
  if (definition.developmentOnly) await assert.rejects(createMatch(pool, ...host, { ...input, development: false }), { code: "DEVELOPMENT_ONLY" });
  await assert.rejects(createMatch(pool, ...host, { ...input, entryAmount: 5 }), { code: "TEST_ECONOMY" });
  await assert.rejects(createMatch(pool, ...invited[0], input), { code: "GAME_TEST_FORBIDDEN" });
  const { rows: [{ id: gameId }] } = await pool.query("select id from games where module_id=$1", [game]);
  let dixitCards;
  let dixitVersion;
  if (game === "dixit") {
    const editor = await readDixitDeck(pool, gameId);
    if (editor.publishedCount < dixitMinimumCards(actors.length)) {
      await assert.rejects(createMatch(pool, ...host, input), { code: "DIXIT_DECK_TOO_SMALL" });
    }
    const mediaIds = Array.from({ length: dixitMinimumCards(actors.length) }, () => randomUUID());
    await pool.query(`insert into media_assets(id, name, width, height, bytes, state)
      select id, 'Carta sintética', 1024, 1536, 1, 'ready' from unnest($1::uuid[]) as id`, [mediaIds]);
    dixitCards = mediaIds.map(mediaId => ({ mediaId, alt: "Arte da versão inicial" }));
    const draft = await saveDixitDeck(pool, ...host, gameId, { revision: editor.revision, cards: dixitCards, publish: false });
    assert.equal(draft.publishedVersion, editor.publishedVersion);
    assert.equal(draft.cards.length, dixitCards.length);
    await assert.rejects(saveDixitDeck(pool, ...host, gameId, { revision: editor.revision, cards: dixitCards, publish: true }), { code: "VERSION_CONFLICT" });
    await assert.rejects(saveDixitDeck(pool, ...invited[0], gameId, { revision: draft.revision, cards: dixitCards, publish: true }), { code: "NOT_FOUND" });
    const published = await saveDixitDeck(pool, ...host, gameId, { revision: draft.revision, cards: dixitCards, publish: true });
    dixitVersion = published.publishedVersion;
    assert.equal(dixitVersion, editor.publishedVersion + 1);
    assert.equal((await listLobbies(pool, host[0])).dixitPlayerLimit, 3);
    const beta = await createMatch(pool, ...invited[0], { ...input, development: false });
    assert.equal(beta.beta, true);
    await lobbyAction(pool, ...invited[0], beta.code, "close", { commandId: randomUUID(), expectedVersion: beta.version });
    await assert.rejects(createMatch(pool, ...host, { ...input, capacity: 4 }), { code: "DIXIT_DECK_TOO_SMALL" });
    const replacement = [{ mediaId: randomUUID(), alt: "Imagem não enviada" }, ...dixitCards.slice(1)];
    await assert.rejects(saveDixitDeck(pool, ...host, gameId, { revision: published.revision, cards: replacement, publish: true }), { code: "MEDIA_UNAVAILABLE" });
  }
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
  if (game === "dixit") {
    await assert.rejects(lobbyAction(pool, ...host, lobby.code, "update", {
      commandId: randomUUID(), expectedVersion: ready.version, options: input.options, capacity: 4, entryAmount: 0,
    }), { code: "DIXIT_DECK_TOO_SMALL" });
  }
  const started = await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: ready.version });
  assert.deepEqual(started.state.notes, []);
  assert.deepEqual(started.state.hand, []);
  assert.deepEqual(started.state.choices, []);
  await assert.rejects(getRoomSync(pool, null, lobby.code), { code: "NOT_FOUND" });
  assert.ok(await validateDeploymentMatches(pool) >= 1);

  if (game === "dixit") {
    const editor = await readDixitDeck(pool, gameId);
    const nextId = randomUUID();
    const draftOnlyId = randomUUID();
    const finalId = randomUUID();
    await pool.query(`insert into media_assets(id, name, width, height, bytes, state)
      select id, 'Nova carta', 1024, 1536, 1, 'ready' from unnest($1::uuid[]) as id`, [[nextId, draftOnlyId, finalId]]);
    const replacement = { mediaId: nextId, alt: "Nova arte" };
    const draft = await saveDixitDeck(pool, ...host, gameId, {
      revision: editor.revision, cards: [...dixitCards, { mediaId: draftOnlyId, alt: "" }], publish: false,
    });
    const removed = dixitCards[0].mediaId;
    const usages = await readMediaUsages(pool, [removed, draftOnlyId]);
    assert.ok(usages.every(usage => usage.usedInDixitDeck));
    assert.equal(usages.find(usage => usage.id === draftOnlyId).preservedForDixit, false);
    await deleteMediaBatch(pool, ...host, [removed, draftOnlyId]);
    const after = await readDixitDeck(pool, gameId);
    assert.equal(after.publishedVersion, dixitVersion);
    assert.equal(after.publishedCount, dixitCards.length);
    assert.equal(after.revision, draft.revision);
    assert.deepEqual(after.cards.map(card => card.mediaId), draft.cards.map(card => card.mediaId));
    assert.deepEqual(after.cards.filter(card => !card.available).map(card => card.mediaId), [removed, draftOnlyId]);
    const api = Fastify();
    t.after(() => api.close());
    await api.register(managementRoutes, {
      pool, mediaStorage: { get: async key => Buffer.from(key) },
      current: async () => null, sessionName: "test", limit: async () => true,
    });
    const originalUrl = `/api/v1/media/${removed}.webp`;
    const original = await api.inject(originalUrl);
    assert.equal(original.statusCode, 200);
    assert.equal(original.body, `${removed}.webp`);
    assert.equal((await pool.query("select state from media_assets where id=$1", [removed])).rows[0].state, "archived");
    assert.equal((await readMedia(pool, "Carta sintética", 0)).items.some(item => item.id === removed), false);
    assert.equal((await listLobbies(pool, host[0])).dixitPlayerLimit, 3);
    await assert.rejects(saveDixitDeck(pool, ...host, gameId, {
      revision: after.revision, cards: dixitCards, publish: true,
    }), { code: "MEDIA_UNAVAILABLE" });
    const published = await saveDixitDeck(pool, ...host, gameId, {
      revision: after.revision, cards: [replacement, ...dixitCards.slice(1)], publish: true,
      replacements: [{ previousId: removed, mediaId: nextId }],
    });
    assert.equal(published.publishedVersion, dixitVersion + 1);
    assert.equal(published.cards[0].mediaId, nextId);
    assert.ok(published.cards.every(card => card.available));
    assert.equal((await listLobbies(pool, host[0])).dixitPlayerLimit, 3);
    const { rows: [match] } = await pool.query("select state from game_matches where id=$1", [lobby.id]);
    assert.equal(match.state.manifest.version, dixitVersion);
    assert.deepEqual(match.state.manifest.cards, dixitCards);
    const corrected = await api.inject({ url: originalUrl, headers: { "if-none-match": original.headers.etag } });
    assert.equal(corrected.statusCode, 200);
    assert.equal(corrected.body, `${nextId}.webp`);
    assert.equal((await api.inject({ url: originalUrl, headers: { "if-none-match": corrected.headers.etag } })).statusCode, 304);
    await deleteMediaBatch(pool, ...host, [nextId]);
    await saveDixitDeck(pool, ...host, gameId, {
      revision: published.revision, cards: [{ mediaId: finalId, alt: "Arte corrigida novamente" }, ...dixitCards.slice(1)], publish: true,
      replacements: [{ previousId: nextId, mediaId: finalId }],
    });
    for (const id of [removed, nextId]) {
      const art = await api.inject(`/api/v1/media/${id}.webp`);
      assert.equal(art.statusCode, 200);
      assert.equal(art.body, `${finalId}.webp`);
    }
  }
  const driver = gameDriver(game);
  for (let step = 0; step < 600; step++) {
    const { rows: [{ state, version }] } = await pool.query("select state,version from game_matches where id=$1", [lobby.id]);
    if (driver.finished(state)) break;
    if (game === "dixit" && ["submit", "vote"].includes(state.phase)) {
      const pending = actors.flatMap((actor, seat) => {
        const choices = driver.projectFor(state, seat).choices;
        if (!choices.length) return [];
        return [{ actor, command: { expectedVersion: version, commandId: randomUUID(),
          action: { type: "social-choice", game, seat, key: choices[0].key } } }];
      });
      assert.equal(pending.length, 2);
      await Promise.all(pending.map(({ actor, command }) => commandMatch(pool, ...actor, lobby.code, command)));
      const [{ actor, command }] = pending;
      await assert.rejects(commandMatch(pool, ...actor, lobby.code, { ...command, commandId: randomUUID() }), { code: "VERSION_CONFLICT" });
      continue;
    }
    if (game === "dixit" && state.phase === "reveal") {
      const upcoming = driver.project(state).dixit.nextStoryteller;
      assert.notEqual(upcoming, undefined);
      await pool.query("update game_matches set state=jsonb_set(state,'{revealDeadline}',to_jsonb(1)),updated_at=now()-interval '2 seconds' where id=$1", [lobby.id]);
      await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
      const { room } = await getRoomSync(pool, host[0], lobby.code);
      assert.equal(room.version, version);
      const key = driver.projectFor(state, upcoming).choices[0].key;
      await commandMatch(pool, ...actors[upcoming], lobby.code, { expectedVersion: version, commandId: randomUUID(),
        action: { type: "social-choice", game, seat: upcoming, key, text: "Uma nova pista" } });
      const { room: nextRound } = await getRoomSync(pool, host[0], lobby.code);
      assert.equal(nextRound.state.round, state.round + 1);
      assert.equal(nextRound.state.phase, "submit");
      continue;
    }
    const seat = state.turn;
    const sync = await getRoomSync(pool, actors[seat][0], lobby.code, started.version);
    assert.equal(sync.reset, true);
    assert.deepEqual(sync.frames, []);
    if ((game === "coup" || game === "skull") && driver.automatic(state)) {
      assert.deepEqual(sync.room.state.choices, []);
      await pool.query("update game_matches set updated_at=now()-interval '4 seconds' where id=$1", [lobby.id]);
      await Promise.all([advanceDeferredMatches(pool), advanceDeferredMatches(pool)]);
      const { room } = await getRoomSync(pool, actors[seat][0], lobby.code);
      assert.equal(room.version, version + 1);
      continue;
    }
    assert.ok(sync.room.state.choices.length > 0);
    let action;
    if (game === "coup") {
      // Use a player's actual choice. Changing it to a bot can return a server-only reaction.
      const choices = sync.room.state.choices;
      const choice = choices.find(({ key }) => key.startsWith("coup:"))
        ?? choices.find(({ key }) => key === "tax" || key.startsWith("pass@"))
        ?? choices[0];
      action = { type: "social-choice", game, seat, key: choice.key };
    } else {
      const simulated = structuredClone(state);
      simulated.players[seat].kind = "normal";
      action = driver.automatic(simulated);
    }
    assert.ok(action);
    const command = { action, commandId: randomUUID(), expectedVersion: version };
    if (!step) await assert.rejects(commandMatch(pool, ...actors[(seat + 1) % actors.length], lobby.code, command), { code: "NOT_YOUR_TURN" });
    assert.deepEqual(await commandMatch(pool, ...actors[seat], lobby.code, command), { ok: true });
    if (!step) assert.deepEqual(await commandMatch(pool, ...actors[seat], lobby.code, command), { ok: true });
  }
  const { room: finished } = await getRoomSync(pool, host[0], lobby.code);
  assert.equal(finished.status, "finished");
  assert.equal((await pool.query("select 1 from game_match_archives where id=$1", [lobby.id])).rowCount, 0);
  const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
  assert.equal(replay.match.game, game);
  assert.equal(replay.match.development, true);
  assert.equal(replay.match.rulesVersion, driver.rulesVersion);
  assert.equal(replay.finalState.phase, "over");
  if (game === "coup") assert.deepEqual(replay.finalState.players.map(player => player.placement).sort((a, b) => a - b), actors.map((_, index) => index + 1));
  assert.ok(replay.frames.length >= 2);
  for (const { action, state } of replay.frames) {
    assert.ok(["start", "step"].includes(action.type));
    assert.deepEqual(state.notes, []);
    assert.deepEqual(state.hand, []);
    assert.deepEqual(state.choices, []);
    if (game === "dixit") {
      assert.deepEqual(state.dixit.hand, []);
      assert.ok(state.dixit.gallery.every(card => card.alt === "Arte da versão inicial"));
      if (state.phase === "vote") assert.ok(state.dixit.gallery.every(card => card.author === undefined && card.voters === undefined));
    }
  }
});

for (const entryAmount of [0, 5]) test(`PostgreSQL Coup público: contas comuns criam, retomam e terminam uma sala ${entryAmount ? "com Croins" : "gratuita"}`, async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const actors = await Promise.all([participant(pool, "user"), participant(pool, "user")]);
  const [host, guest] = actors;
  const game = "coup";
  const input = { game, requestId: randomUUID(), capacity: 2, options: gameDefinitions.coup.defaults, entryAmount };
  const balance = async userId => Number((await pool.query("select balance from wallet_accounts where user_id=$1", [userId])).rows[0].balance);
  if (entryAmount) {
    for (const [userId] of actors) {
      const { rows: [{ id }] } = await pool.query("insert into wallet_accounts(user_id,kind) values($1,'user') returning id", [userId]);
      await transferCroins(pool, { scope: "match-test-grant", idempotencyKey: randomUUID(), from: "00000000-0000-4000-8000-000000000001", to: id, actorAccountId: id, amount: 30, reason: "Test grant", reference: userId });
    }
  }
  await assert.rejects(createMatch(pool, ...host, { ...input, bots: 1 }), { code: "INVALID_INPUT" });
  const lobby = await createMatch(pool, ...host, input);
  assert.ok((await listLobbies(pool, guest[0])).items.some(room => room.code === lobby.code));
  const joined = await lobbyAction(pool, ...guest, lobby.code, "join", { commandId: randomUUID() });
  for (const [id] of actors) {
    await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values ($1,$2,$3,now()+interval '1 hour')", [randomUUID(), lobby.id, id]);
  }
  const started = await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: joined.version });
  assert.equal(started.status, "playing");
  if (entryAmount) {
    assert.equal(started.potTotal, entryAmount * actors.length);
    assert.equal(started.settlement, "pending");
    for (const [id] of actors) assert.equal(await balance(id), 30 - entryAmount);
  }
  assert.deepEqual((await getRoomSync(pool, null, lobby.code)).room.state.coup.ownHand, []);
  assert.equal((await getRoomSync(pool, guest[0], lobby.code, joined.version)).room.state.coup.ownHand.length, 2);

  const driver = gameDriver(game);
  for (let step = 0; step < 100; step++) {
    const { rows: [{ state, version, status }] } = await pool.query("select state,version,status from game_matches where id=$1", [lobby.id]);
    if (status === "finished") break;
    if (driver.automatic(state)) {
      await pool.query("update game_matches set updated_at=now()-interval '2 seconds' where id=$1", [lobby.id]);
      await advanceDeferredMatches(pool);
      continue;
    }
    const seat = state.turn;
    const choices = driver.projectFor(state, seat).choices;
    const key = (choices.find(choice => choice.key.startsWith("coup:")) ?? choices[0]).key;
    await commandMatch(pool, ...actors[seat], lobby.code, { commandId: randomUUID(), expectedVersion: version, action: { type: "social-choice", game, seat, key } });
  }
  const { room: finished } = await getRoomSync(pool, guest[0], lobby.code);
  assert.equal(finished.status, "finished");
  const replay = await readOwnMatchReplay(pool, guest[0], lobby.code, 0, 100);
  assert.equal(replay.match.development, false);
  assert.equal(replay.finalState.phase, "over");
  const { rows: [{ slug }] } = await pool.query("select slug from games where module_id=$1", [game]);
  const [winnerSeat] = replay.finalState.winners;
  const winnerId = actors[winnerSeat][0];
  const loserId = actors[1 - winnerSeat][0];
  if (entryAmount) {
    assert.equal(finished.settlement, "paid");
    assert.deepEqual(finished.payouts, [{ seat: winnerSeat, amount: entryAmount * actors.length, house: false }]);
    assert.equal(await balance(winnerId), 30 + entryAmount);
    assert.equal(await balance(loserId), 30 - entryAmount);
  } else {
    assert.equal((await pool.query("select 1 from game_match_stakes where match_id=$1", [lobby.id])).rowCount, 0);
  }
  for (const gameFilter of [{}, { game: slug }]) {
    const query = { ...gameFilter, period: "all", page: 1 };
    for (const [category, creditedId, otherId] of [["wins", winnerId, loserId], ["losers", loserId, winnerId]]) {
      const ranking = await readRanking(pool, { ...query, category }, creditedId);
      assert.equal(ranking.own?.userId, creditedId);
      assert.equal(ranking.own?.value, 1);
      assert.equal(ranking.own?.games, 1);
      assert.equal((await readRanking(pool, { ...query, category }, otherId)).own, null);
    }
  }
});

test("PostgreSQL Coup: salas de 2 a 10 bots iniciam, concluem e preservam o replay", async t => {
  assert.ok(process.env.TEST_DATABASE_URL);
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const host = await participant(pool, "admin");
  const input = { game: "coup", options: gameDefinitions.coup.defaults, development: true, onlyBots: true };
  await assert.rejects(createMatch(pool, ...host, { ...input, requestId: randomUUID(), capacity: 11, bots: 11 }));

  for (const [bots, deckCount] of [[2, 11], [3, 9], [4, 7], [5, 5], [6, 3], [7, 6], [8, 4], [9, 7], [10, 5]]) {
    await t.test(`${bots} bots`, async () => {
      // A sala pode começar com algumas vagas vazias.
      const capacity = bots === 7 ? 10 : bots;
      const lobby = await createMatch(pool, ...host, { ...input, requestId: randomUUID(), capacity, bots });
      const started = await lobbyAction(pool, ...host, lobby.code, "start", { commandId: randomUUID(), expectedVersion: lobby.version });
      assert.equal(started.capacity, capacity);
      assert.equal(started.state.coup.deckCount, deckCount);
      assert.deepEqual(started.state.coup.seats.map(seat => seat.hiddenCount), Array(bots).fill(2));
      let version = started.version;
      for (let step = 0; step < 2000; step++) {
        await stepTest(pool, ...host, lobby.code, { commandId: randomUUID(), expectedVersion: version++ });
        const { rows: [match] } = await pool.query("select status from game_matches where id=$1", [lobby.id]);
        if (match.status === "finished") break;
      }
      const { room } = await getRoomSync(pool, host[0], lobby.code);
      assert.equal(room.status, "finished");
      assert.deepEqual(room.state.players.map(player => player.placement).sort((a, b) => a - b), Array.from({ length: bots }, (_, index) => index + 1));
      const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [lobby.id]);
      const replay = await readMatchReplay(pool, gameId, lobby.id, 0, 100);
      assert.equal(replay.match.players.length, bots);
      assert.equal(replay.frames[0].state.coup.deckCount, deckCount);
      assert.equal(replay.finalState.winners.length, 1);
      assert.deepEqual(replay.finalState.players.map(player => player.placement).sort((a, b) => a - b), Array.from({ length: bots }, (_, index) => index + 1));
      assert.ok(replay.frames.every(({ state }) => state.coup.seats.length === bots && state.coup.ownHand.length === 0));
    });
  }
});
