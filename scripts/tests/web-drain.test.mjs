import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { delay, health, sourceRoot } from '../runtime.mjs';

test('Next fecha upgrades e cabeçalhos incompletos, preservando a resposta HTTP aceita', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'croebet-web-drain-'));
  const modules = join(sourceRoot, 'apps/web/node_modules');
  const cli = join(modules, 'next/dist/bin/next');
  const env = { PATH: process.env.PATH, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' };
  const pendingResponse = Promise.withResolvers();
  const upstream = createServer((req, res) => {
    if (req.url === '/hold') pendingResponse.resolve(res);
    else res.end('ready');
  });
  upstream.on('upgrade', (_req, socket) => {
    socket.on('end', () => socket.end());
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  let web, socket, incomplete, http;
  t.after(async () => {
    socket?.destroy();
    incomplete?.destroy();
    http?.destroy();
    if (web && web.exitCode === null && web.signalCode === null) {
      const exited = once(web, 'exit');
      web.kill('SIGKILL');
      await exited;
    }
    upstream.close();
    rmSync(root, { recursive: true, force: true });
  });
  symlinkSync(modules, join(root, 'node_modules'));
  mkdirSync(join(root, 'pages'));
  writeFileSync(join(root, 'pages/index.js'), 'export default function Home() { return null; }');
  writeFileSync(join(root, 'next.config.mjs'), `export default {
    rewrites: async () => [{source: '/api/v1/:path*', destination: 'http://127.0.0.1:${upstream.address().port}/:path*'}],
  };`);
  const build = spawn(process.execPath, [cli, 'build', '--webpack'], { cwd: root, env, stdio: 'inherit' });
  assert.deepEqual(await once(build, 'exit', { signal: t.signal }), [0, null]);

  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  web = spawn(process.execPath, [cli, 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: root, env, stdio: 'inherit' });
  for (let attempt = 0; attempt < 50 && !await health(port); attempt++) await delay(100);
  assert.equal(await health(port), true);

  socket = createConnection({ host: '127.0.0.1', port });
  await once(socket, 'connect', { signal: t.signal });
  socket.write('GET /api/v1/realtime HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
  const [handshake] = await once(socket, 'data', { signal: t.signal });
  assert.match(handshake.toString(), /^HTTP\/1\.1 101 /);

  incomplete = createConnection({ host: '127.0.0.1', port });
  await once(incomplete, 'connect', { signal: t.signal });
  incomplete.write('GET /api/v1/hold HTTP/1.1\r\nHost:');
  http = request({ host: '127.0.0.1', port, path: '/api/v1/hold' });
  const response = once(http, 'response', { signal: t.signal });
  http.end();
  const accepted = await pendingResponse.promise;

  const disconnected = once(socket, 'close', { signal: AbortSignal.timeout(3000) });
  const incompleteClosed = once(incomplete, 'close', { signal: AbortSignal.timeout(3000) });
  const exited = once(web, 'exit', { signal: t.signal });
  web.kill('SIGTERM');
  await Promise.all([disconnected, incompleteClosed]);
  assert.equal(web.exitCode, null);
  accepted.end('completed');
  const [result] = await response;
  assert.equal(result.statusCode, 200);
  assert.equal(await new Response(ReadableStream.from(result)).text(), 'completed');
  assert.deepEqual(await exited, [143, null]);
});
