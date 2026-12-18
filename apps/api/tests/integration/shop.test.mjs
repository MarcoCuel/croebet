import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { io } from "socket.io-client";
import { createApp } from "../../dist/app.js";
import { createDatabase } from "../../dist/db/client.js";
import { authRoutes } from "../../dist/modules/auth/routes.js";
import { csrfToken, newToken, tokenHash } from "../../dist/modules/auth/security.js";
import { grantInitialBalance } from "../../dist/modules/economy/service.js";
import { createMatch, lobbyAction, getMatch } from "../../dist/modules/matches/service.js";

test("PostgreSQL e Socket.IO: compra de chapéu e atualização do host em sala aberta", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure um banco exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  const app = createApp(async () => {});
  let socket;
  t.after(async () => {
    socket?.disconnect();
    await app.close();
    await pool.end();
  });
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const config = { APP_ENV: "test", WEB_ORIGIN: "http://localhost:3000", DEV_WEB_ORIGINS: "", CSRF_SECRET: "shop-test-secret-only-32-characters" };
  await app.register(authRoutes, { pool, config, mediaStorage: {} });
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });

  async function actor(role) {
    const name = `Shop_${randomUUID().slice(0, 8)}`;
    const token = newToken();
    const hash = tokenHash(token);
    const nonce = newToken();
    const csrf = csrfToken(config.CSRF_SECRET, nonce, token);
    const { rows: [{ id }] } = await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'fixture',$2) returning id", [name, role]);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await grantInitialBalance(client, id);
      await client.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 hour',now()+interval '1 hour')", [hash, id]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
    return { id, hash, csrf, headers: { origin: config.WEB_ORIGIN, cookie: `croebet-session=${token}; croebet-csrf=${nonce}`, "x-csrf-token": csrf } };
  }

  const admin = await actor("admin");
  const host = await actor("user");
  const viewer = await actor("user");
  const request = (method, url, person, payload) => app.inject({ method, url: `/api/v1${url}`, headers: person?.headers, payload });
  const { rows: [{ id: imageId }] } = await pool.query(
    "insert into media_assets(name,width,height,bytes,state,created_by) values('chapéu.png',24,24,100,'ready',$1) returning id", [admin.id],
  );
  const itemInput = { name: "Coroa rosa", category: "hat", imageId, price: 8, active: true };
  assert.equal((await request("POST", "/admin/shop", host, itemInput)).statusCode, 404);
  const created = await request("POST", "/admin/shop", admin, itemInput);
  assert.equal(created.statusCode, 200, created.body);
  const item = created.json();
  const expensive = (await request("POST", "/admin/shop", admin, { ...itemInput, name: "Cartola", price: 50 })).json();
  assert.equal((await request("GET", "/shop")).json().items.find(entry => entry.id === item.id).owned, false);
  assert.equal((await request("DELETE", `/admin/media/${imageId}`, admin)).json().error.code, "SHOP_IMAGE_IN_USE");

  const purchase = `/shop/items/${item.id}/purchase`;
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: item.id })).json().error.code, "NOT_OWNED");
  assert.equal((await request("POST", purchase, host, { price: 7 })).json().error.code, "PRICE_CHANGED");
  assert.equal((await request("POST", `/shop/items/${expensive.id}/purchase`, host, { price: 50 })).json().error.code, "INSUFFICIENT_FUNDS");
  const receipts = await Promise.all([request("POST", purchase, host, { price: 8 }), request("POST", purchase, host, { price: 8 })]);
  for (const receipt of receipts) {
    assert.equal(receipt.statusCode, 200, receipt.body);
    assert.equal(receipt.json().items.find(entry => entry.id === item.id).owned, true);
  }
  assert.deepEqual((await request("GET", "/me/wallet", host)).json(), { balance: 22 });
  const expenses = (await request("GET", "/me/transactions?direction=expense", host)).json().items;
  assert.deepEqual(expenses.map(({ amount, description, reference }) => ({ amount, description, reference })), [
    { amount: -8, description: "Compra na loja", reference: "Coroa rosa" },
  ]);

  const withdrawn = await request("PATCH", `/admin/shop/${item.id}`, admin, { ...itemInput, active: false, version: item.version });
  assert.equal(withdrawn.statusCode, 200, withdrawn.body);
  assert.equal((await request("GET", "/shop", viewer)).json().items.some(entry => entry.id === item.id), false);
  assert.equal((await request("GET", "/shop", host)).json().items.some(entry => entry.id === item.id && entry.owned), true);

  const room = await createMatch(pool, host.id, host.hash, {
    requestId: randomUUID(), game: "flip7", capacity: 3, options: { mode: "classic", brutal: false },
  });
  assert.equal(room.hostHatUrl, undefined);
  assert.equal((await request("POST", `/shop/items/${expensive.id}/purchase`, viewer, { price: 50 })).statusCode, 409);

  socket = io(origin, {
    path: "/api/v1/realtime", addTrailingSlash: false, transports: ["websocket"], reconnection: false, autoConnect: false,
    extraHeaders: viewer.headers, auth: { csrf: viewer.csrf },
  });
  const rooms = [];
  const directories = [];
  socket.on("room", update => rooms.push(update.room));
  socket.on("lobbies", directory => directories.push(directory));
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
    socket.connect();
  });
  assert.equal((await socket.timeout(5000).emitWithAck("watch", { code: room.code, afterVersion: room.version, directory: true })).ok, true);
  async function checkHat(imageUrl) {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      const latest = rooms.at(-1);
      const listed = directories.at(-1)?.items.find(candidate => candidate.code === room.code);
      if (latest && listed && latest.hostHatUrl === imageUrl && listed.hostHatUrl === imageUrl) {
        assert.equal(latest.version, room.version);
        return;
      }
      await delay(10);
    }
    assert.fail(`A sala e a lista não receberam o chapéu ${imageUrl ?? "padrão"}.`);
  }

  await checkHat(undefined);
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: item.id })).json().equippedHatId, item.id);
  await checkHat(item.imageUrl);
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: null })).json().equippedHatId, null);
  await checkHat(undefined);

  await request("PUT", "/shop/equipped-hat", host, { itemId: item.id });
  await checkHat(item.imageUrl);
  const joined = await lobbyAction(pool, viewer.id, viewer.hash, room.code, "join", { commandId: randomUUID() });
  await lobbyAction(pool, host.id, host.hash, room.code, "leave", { commandId: randomUUID(), expectedVersion: joined.version });
  const transferred = await getMatch(pool, viewer.id, room.code);
  assert.equal(transferred.hostId, viewer.id);
  assert.equal(transferred.hostHatUrl, undefined);
  await pool.query("delete from game_matches where id=$1", [room.id]);
});
