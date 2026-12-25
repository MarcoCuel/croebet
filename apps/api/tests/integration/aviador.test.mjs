import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { aviadorTimeTo } from "@croebet/shared";
import { createApp } from "../../dist/app.js";
import { createDatabase } from "../../dist/db/client.js";
import { authRoutes } from "../../dist/modules/auth/routes.js";
import { csrfToken, newToken, tokenHash } from "../../dist/modules/auth/security.js";
import { grantInitialBalance } from "../../dist/modules/economy/service.js";

test("PostgreSQL: código secreto, apostas em Croins e saque no Aviador", async t => {
  assert.ok(process.env.TEST_DATABASE_URL, "Configure um banco exclusivo de test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  const app = createApp(async () => {});
  t.after(async () => { await app.close(); await pool.end(); });
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  const config = { APP_ENV: "test", WEB_ORIGIN: "http://localhost:3000", DEV_WEB_ORIGINS: "", CSRF_SECRET: "aviador-test-secret-only-32-chars!" };
  await app.register(authRoutes, { pool, config, mediaStorage: {} });

  async function actor(role) {
    const token = newToken();
    const nonce = newToken();
    const { rows: [{ id }] } = await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'fixture',$2) returning id", [`Avia_${randomUUID().slice(0, 8)}`, role]);
    const client = await pool.connect();
    try {
      await client.query("begin");
      await grantInitialBalance(client, id);
      await client.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 hour',now()+interval '1 hour')", [tokenHash(token), id]);
      await client.query("commit");
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
    return { id, headers: { origin: config.WEB_ORIGIN, cookie: `croebet-session=${token}; croebet-csrf=${nonce}`, "x-csrf-token": csrfToken(config.CSRF_SECRET, nonce, token) } };
  }
  const request = (method, url, person, payload) => app.inject({ method, url: `/api/v1${url}`, headers: person?.headers, payload });
  const balance = async person => (await request("GET", "/me/wallet", person)).json().balance;
  const bet = (person, stake, autoTarget = null, requestId = randomUUID()) => request("POST", "/aviador/rounds", person, { requestId, stake, autoTarget });
  // O sorteio é aleatório: o teste fixa a queda e o tempo decorrido direto no banco.
  const rig = (id, crash, multiplier) => pool.query("update aviador_rounds set crash=$2,started_at=clock_timestamp()-make_interval(secs => $3::float8/1000) where id=$1", [id, crash, aviadorTimeTo(multiplier)]);

  const player = await actor("user");
  const stranger = await actor("user");
  const admin = await actor("admin");

  assert.equal((await request("GET", "/aviador")).statusCode, 401);
  assert.equal((await request("GET", "/aviador", player)).statusCode, 404);
  assert.equal((await bet(player, 5)).statusCode, 404);
  assert.equal(await balance(player), 30);

  const unlocked = await request("POST", "/coupons/redeem", player, { code: " naoaposte ", requestId: randomUUID() });
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  assert.equal(unlocked.json().unlockedGame, "aviador");
  assert.equal(unlocked.json().balance, 30);
  assert.equal((await request("POST", "/coupons/redeem", player, { code: "NAOAPOSTE", requestId: randomUUID() })).statusCode, 200);
  assert.equal((await pool.query("select 1 from coupon_redemptions r join wallet_accounts a on a.id=r.account_id where a.user_id=$1", [player.id])).rows.length, 0);
  assert.deepEqual((await request("GET", "/aviador", player)).json(), { active: null, history: [] });
  assert.equal((await request("GET", "/aviador", stranger)).statusCode, 404);
  const reserved = await request("POST", "/admin/coupons", admin, { code: "naoaposte", amount: 10, limit: null, startsAt: null, endsAt: null, paused: false, version: 0, reason: "" });
  assert.equal(reserved.json().error.code, "COUPON_RESERVED", reserved.body);

  // Saque manual: debita a entrada, esconde a queda, paga uma vez só.
  const requestId = randomUUID();
  const flying = (await bet(player, 10, null, requestId)).json();
  assert.equal(flying.status, "flying");
  assert.equal("crash" in flying, false);
  assert.equal(await balance(player), 20);
  await rig(flying.id, 10_000, 200);
  assert.equal((await bet(player, 10, null, requestId)).json().id, flying.id);
  assert.equal((await bet(player, 11, null, requestId)).json().error.code, "IDEMPOTENCY_CONFLICT");
  assert.equal((await bet(player, 5)).json().error.code, "FLIGHT_IN_PROGRESS");
  assert.equal(await balance(player), 20);
  assert.equal((await request("POST", `/aviador/rounds/${flying.id}/cashout`, stranger)).statusCode, 404);
  const cashouts = await Promise.all([1, 2, 3].map(() => app.inject({
    method: "POST",
    url: `/api/v1/aviador/rounds/${flying.id}/cashout`,
    headers: { ...player.headers, "content-type": "application/json", "transfer-encoding": "chunked" },
    payload: "{}",
  })));
  const cashed = cashouts[0].json();
  assert.equal(cashed.status, "cashed");
  assert.ok(cashed.cashout >= 200 && cashed.cashout < 400, `sacou em ${cashed.cashout}`);
  assert.equal(cashed.payout, Math.floor(10 * cashed.cashout / 100));
  for (const other of cashouts) assert.deepEqual(other.json(), cashed);
  assert.equal(await balance(player), 20 + cashed.payout);

  // Queda: sacar depois não paga.
  const before = await balance(player);
  const lost = (await bet(player, 5)).json();
  await rig(lost.id, 150, 151);
  assert.deepEqual((await request("POST", `/aviador/rounds/${lost.id}/cashout`, player)).json(), { id: lost.id, stake: 5, autoTarget: null, status: "crashed", crash: 150 });
  assert.equal(await balance(player), before - 5);

  // Automático: a espera responde sozinha quando o alvo é alcançado.
  const auto = (await bet(player, 5, 300)).json();
  await rig(auto.id, 300, 295);
  const settled = (await request("GET", `/aviador/rounds/${auto.id}`, player)).json();
  assert.deepEqual([settled.status, settled.cashout, settled.payout], ["cashed", 300, 15]);
  assert.equal(await balance(player), before + 5);
  assert.equal((await request("GET", `/aviador/rounds/${auto.id}`, stranger)).statusCode, 404);

  // Aba fechada: o voo pendente é apurado na volta.
  const abandoned = (await bet(player, 5)).json();
  await rig(abandoned.id, 120, 500);
  const state = (await request("GET", "/aviador", player)).json();
  assert.equal(state.active, null);
  // `rig` altera o horário de decolagem, então a ordem aqui não é a do jogo.
  assert.deepEqual(state.history.map(round => round.id).sort(), [flying.id, lost.id, auto.id, abandoned.id].sort());

  assert.equal((await bet(player, 1000)).json().error.code, "INSUFFICIENT_FUNDS");
  assert.equal((await bet(player, 0)).statusCode, 400);
  const reasons = (await request("GET", "/me/transactions", player)).json().items.map(item => item.description);
  assert.equal(reasons.filter(reason => reason === "Aposta no Aviador").length, 4);
  assert.equal(reasons.filter(reason => reason === "Prêmio no Aviador").length, 2);
});
