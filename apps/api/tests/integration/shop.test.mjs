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

test("PostgreSQL e Socket.IO: compra de chapéu e chapéus de participantes em sala aberta", async t => {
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
    return { id, name, hash, csrf, headers: { origin: config.WEB_ORIGIN, cookie: `croebet-session=${token}; croebet-csrf=${nonce}`, "x-csrf-token": csrf } };
  }

  const admin = await actor("admin");
  const host = await actor("user");
  const viewer = await actor("user");
  const request = (method, url, person, payload) => app.inject({ method, url: `/api/v1${url}`, headers: person?.headers, payload });
  const { rows: [{ id: imageId }] } = await pool.query(
    "insert into media_assets(id,name,width,height,bytes,state,created_by) values($1,'chapéu.png',24,24,100,'ready',$2) returning id", [randomUUID(),admin.id],
  );
  const itemInput = { name: "Coroa rosa", category: "hat", imageId, price: 8, active: true };
  assert.equal((await request("POST", "/admin/shop", host, itemInput)).statusCode, 404);
  const promotion = { enabled: true, type: "percent", amount: 20, startsAt: null, endsAt: null };
  const created = await request("POST", "/admin/shop", admin, { ...itemInput, price: 10, promotion });
  assert.equal(created.statusCode, 200, created.body);
  const item = created.json();
  const expensive = (await request("POST", "/admin/shop", admin, { ...itemInput, name: "Cartola", price: 50 })).json();
  assert.equal((await request("GET", "/shop")).json().items.find(entry => entry.id === item.id).owned, false);
  assert.equal((await request("DELETE", `/admin/media/${imageId}`, admin)).json().error.code, "SHOP_IMAGE_IN_USE");

  const purchase = `/shop/items/${item.id}/purchase`;
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: item.id })).json().error.code, "NOT_OWNED");
  assert.equal((await request("POST", purchase, host, { price: 7 })).json().error.code, "PRICE_CHANGED");
  assert.equal((await request("POST", purchase, host, { price: 10 })).json().error.code, "PRICE_CHANGED");
  const promoItem = (await request("GET", "/shop")).json().items.find(entry => entry.id === item.id);
  assert.equal(promoItem.price, 8);
  assert.equal(promoItem.originalPrice, 10);
  assert.deepEqual(promoItem.promotion, promotion);
  assert.equal((await request("POST", `/shop/items/${expensive.id}/purchase`, host, { price: 50 })).json().error.code, "INSUFFICIENT_FUNDS");
  const receipts = await Promise.all([request("POST", purchase, host, { price: 8 }), request("POST", purchase, host, { price: 8 })]);
  for (const receipt of receipts) {
    assert.equal(receipt.statusCode, 200, receipt.body);
    const acquired = receipt.json().items.find(entry => entry.id === item.id);
    assert.equal(acquired.owned, true);
    assert.equal(acquired.price, 8);
    assert.equal(acquired.originalPrice, 10);
    assert.deepEqual(acquired.promotion, promotion);
  }
  assert.deepEqual((await request("GET", "/me/wallet", host)).json(), { balance: 22 });
  const expenses = (await request("GET", "/me/transactions?direction=expense", host)).json().items;
  assert.deepEqual(expenses.map(({ amount, description, reference }) => ({ amount, description, reference })), [
    { amount: -8, description: "Compra na loja", reference: "Coroa rosa" },
  ]);

  const detailPath = `/admin/shop/${item.id}`;
  assert.equal((await request("GET", detailPath, host)).statusCode, 404);
  assert.equal((await request("GET", `/admin/shop/${randomUUID()}`, admin)).statusCode, 404);
  const withdrawn = await request("PATCH", detailPath, admin, {
    ...itemInput, name: "Coroa renomeada", price: 12, active: false, version: item.version,
  });
  assert.equal(withdrawn.statusCode, 200, withdrawn.body);
  const detail = await request("GET", `${detailPath}?q=${host.name}`, admin);
  assert.equal(detail.statusCode, 200, detail.body);
  const { item: edited, purchases, audit } = detail.json();
  assert.equal(edited.name, "Coroa renomeada");
  assert.equal(edited.price, 12);
  assert.equal(purchases.total, 1);
  assert.equal(purchases.items.length, 1);
  assert.equal(purchases.items[0].userId, host.id);
  assert.equal(purchases.items[0].itemName, itemInput.name);
  assert.equal(purchases.items[0].price, itemInput.price);
  assert.equal(purchases.items[0].originalPrice, 10);
  assert.ok(Number.isFinite(Date.parse(purchases.items[0].createdAt)));
  assert.deepEqual(audit.items.map(entry => entry.action).sort(), ["shop.created", "shop.updated"]);
  assert.deepEqual((await request("GET", `${detailPath}?q=${viewer.name}`, admin)).json().purchases,
    { total: 1, items: [], hasMore: false });
  assert.equal((await request("GET", "/shop", viewer)).json().items.some(entry => entry.id === item.id), false);
  assert.equal((await request("GET", "/shop", host)).json().items.some(entry => entry.id === item.id && entry.owned), true);

  const lifecycle = `${detailPath}/lifecycle`;
  assert.equal((await request("POST", lifecycle, host, { action: "archive", version: edited.version })).statusCode, 404);
  const blockedDelete = await request("POST", lifecycle, admin, { action: "delete", version: edited.version });
  assert.equal(blockedDelete.json().error.code, "SHOP_ITEM_PURCHASED");
  const archived = await request("POST", lifecycle, admin, { action: "archive", version: edited.version });
  assert.equal(archived.statusCode, 200, archived.body);
  const archivedDetail = (await request("GET", detailPath, admin)).json();
  assert.equal(archivedDetail.item.archived, true);
  assert.equal(archivedDetail.item.active, false);
  assert.equal(archivedDetail.purchases.total, 1);
  assert.ok(archivedDetail.audit.items.some(entry => entry.action === "shop.archived"));
  assert.equal((await request("GET", "/shop", host)).json().items.some(entry => entry.id === item.id && entry.owned), true);
  const blockedPublish = await request("PATCH", detailPath, admin, { ...itemInput, version: archivedDetail.item.version });
  assert.equal(blockedPublish.json().error.code, "SHOP_ITEM_ARCHIVED");

  const creation = { requestId: randomUUID(), game: "flip7", capacity: 3, options: { mode: "classic", brutal: false } };
  const room = await createMatch(pool, host.id, host.hash, creation);
  assert.equal(room.participants[0].equippedHatUrl, undefined);
  await pool.query("update game_matches set creation_response=creation_response || jsonb_build_object('hostHatUrl',$2::text) where id=$1", [room.id, item.imageUrl]);
  const retried = await createMatch(pool, host.id, host.hash, creation);
  assert.equal(retried.id, room.id);
  assert.equal(Object.hasOwn(retried, "hostHatUrl"), false);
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
  async function checkHat(userId, imageUrl, version = room.version) {
    const end = Date.now() + 5000;
    while (Date.now() < end) {
      const latest = rooms.at(-1);
      const listed = directories.at(-1)?.items.find(candidate => candidate.code === room.code);
      const participant = latest?.participants.find(person => person.userId === userId);
      const listedParticipant = listed?.participants.find(person => person.userId === userId);
      if (participant && listedParticipant && latest.version === version &&
          participant.equippedHatUrl === imageUrl && listedParticipant.equippedHatUrl === imageUrl) {
        assert.equal(listed.version, version);
        return;
      }
      await delay(10);
    }
    assert.fail(`A sala e a lista não receberam o chapéu ${imageUrl ?? "desequipado"}.`);
  }

  await checkHat(host.id, undefined);
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: item.id })).json().equippedHatId, item.id);
  await checkHat(host.id, item.imageUrl);
  assert.equal((await request("PUT", "/shop/equipped-hat", host, { itemId: null })).json().equippedHatId, null);
  await checkHat(host.id, undefined);

  await request("PUT", "/shop/equipped-hat", host, { itemId: item.id });
  await checkHat(host.id, item.imageUrl);
  const joined = await lobbyAction(pool, viewer.id, viewer.hash, room.code, "join", { commandId: randomUUID() });
  const viewerImageId = randomUUID();
  await pool.query("insert into media_assets(id,name,width,height,bytes,state,created_by) values($1,'outro-chapeu.png',24,24,100,'ready',$2)", [viewerImageId, admin.id]);
  const viewerHat = (await request("POST", "/admin/shop", admin, { ...itemInput, imageId: viewerImageId, name: "Chapéu da outra conta" })).json();
  assert.equal((await request("POST", `/shop/items/${viewerHat.id}/purchase`, viewer, { price: 8 })).statusCode, 200);
  assert.equal((await request("PUT", "/shop/equipped-hat", viewer, { itemId: viewerHat.id })).json().equippedHatId, viewerHat.id);
  await checkHat(viewer.id, viewerHat.imageUrl, joined.version);
  await checkHat(host.id, item.imageUrl, joined.version);
  assert.equal((await request("GET", "/me", viewer)).json().user.equippedHatUrl, viewerHat.imageUrl);
  assert.equal((await request("GET", `/profiles/${viewer.name}`)).json().equippedHatUrl, viewerHat.imageUrl);
  await lobbyAction(pool, host.id, host.hash, room.code, "leave", { commandId: randomUUID(), expectedVersion: joined.version });
  const transferred = await getMatch(pool, viewer.id, room.code);
  assert.equal(transferred.hostId, viewer.id);
  assert.equal(transferred.participants.find(person => person.userId === viewer.id).equippedHatUrl, viewerHat.imageUrl);
  const restored = await request("POST", lifecycle, admin, { action: "restore", version: archivedDetail.item.version });
  assert.equal(restored.statusCode, 200, restored.body);
  const restoredDetail = (await request("GET", detailPath, admin)).json();
  assert.equal(restoredDetail.item.archived, false);
  assert.equal(restoredDetail.item.active, false);
  assert.equal(restoredDetail.purchases.total, 1);

  const promoBuyer = await actor("user");
  const now = new Date();
  const future = new Date(now.getTime() + 3600000).toISOString();
  const past = new Date(now.getTime() - 3600000).toISOString();
  const fixed = { enabled: true, type: "fixed", amount: 4, startsAt: future, endsAt: null };
  const timedInput = { ...itemInput, name: "Promoção agendada", price: 10, promotion: fixed };
  const timed = (await request("POST", "/admin/shop", admin, timedInput)).json();
  const timedPurchase = `/shop/items/${timed.id}/purchase`;
  assert.equal((await request("POST", timedPurchase, promoBuyer, { price: 6 })).json().error.code, "PRICE_CHANGED");
  const expired = (await request("PATCH", `/admin/shop/${timed.id}`, admin, {
    ...timedInput, promotion: { ...fixed, startsAt: null, endsAt: past }, version: timed.version,
  })).json();
  assert.equal((await request("POST", timedPurchase, promoBuyer, { price: 6 })).json().error.code, "PRICE_CHANGED");
  const activePromo = await request("PATCH", `/admin/shop/${timed.id}`, admin, {
    ...timedInput, promotion: { ...fixed, startsAt: past, endsAt: future }, version: expired.version,
  });
  assert.equal(activePromo.statusCode, 200, activePromo.body);
  assert.equal((await request("POST", timedPurchase, promoBuyer, { price: 10 })).json().error.code, "PRICE_CHANGED");
  assert.equal((await request("POST", timedPurchase, promoBuyer, { price: 6 })).statusCode, 200);
  assert.deepEqual((await request("GET", "/me/wallet", promoBuyer)).json(), { balance: 24 });

  const removed = await request("POST", `/admin/shop/${expensive.id}/lifecycle`, admin, { action: "delete", version: expensive.version });
  assert.equal(removed.statusCode, 200, removed.body);
  assert.equal((await request("GET", `/admin/shop/${expensive.id}`, admin)).statusCode, 404);
  assert.equal((await request("GET", `/admin/audit/${expensive.id}`, admin)).json().items.some(entry => entry.action === "shop.deleted"), true);
  await pool.query("delete from game_matches where id=$1", [room.id]);
});
