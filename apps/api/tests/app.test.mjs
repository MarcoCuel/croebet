import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../dist/app.js";
import { readConfig } from "../dist/config.js";
test("liveness independente do banco; readiness falha sem vazar detalhes", async t => {
  const app = createApp(async () => { throw new Error("postgresql://user:secret@private/db"); });
  t.after(() => app.close());
  const health = await app.inject("/api/v1/health");
  assert.equal(health.statusCode, 200);
  assert.equal(health.headers["x-content-type-options"], "nosniff");
  assert.equal(health.headers["x-frame-options"], "DENY");
  assert.match(health.headers["content-security-policy"], /frame-ancestors 'none'/);
  const result = await app.inject("/api/v1/health/ready");
  assert.equal(result.statusCode, 503);
  assert.deepEqual(result.json(), { status: "unavailable" });
  assert.equal((await app.inject("/api/v1/unknown")).statusCode, 404);
});
test("readiness sinaliza banco validado e configuração recusa valores inválidos", async t => {
  const app = createApp(async () => {}); t.after(() => app.close());
  assert.deepEqual((await app.inject("/api/v1/health/ready")).json(), { status: "ready" });
  assert.throws(() => readConfig({ APP_ENV: "test", DATABASE_URL: "not-a-url" }));
  assert.throws(() => readConfig({ DATABASE_URL: "postgresql://localhost/db" }));
  assert.throws(() => readConfig({ APP_ENV: "test", DATABASE_URL: "postgresql://localhost/db", API_PORT: "0" }));
});

test("aviso de deploy é público, sem cache, expira e não expõe conteúdo inválido", async t => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "croebet-notice-test-"));
  const file = join(root, "deployment.json");
  const app = createApp(async () => {}, false, file);
  t.after(async () => { await app.close(); await rm(root, { recursive: true }); });
  const get = () => app.inject("/api/v1/health/deployment");
  assert.deepEqual((await get()).json(), { notice: null });
  const notice = { phase: "scheduled", expiresAt: Date.now() + 30000 };
  await writeFile(file, JSON.stringify(notice));
  const result = await get();
  assert.deepEqual(result.json(), { notice });
  assert.match(result.headers["cache-control"], /no-store/);
  await writeFile(file, JSON.stringify({ ...notice, expiresAt: 1 }));
  assert.deepEqual((await get()).json(), { notice: null });
  await writeFile(file, '{"secret":"postgresql://private"}');
  const invalid = await get();
  assert.equal(invalid.statusCode, 503);
  assert.ok(!invalid.body.includes("private"));
});
