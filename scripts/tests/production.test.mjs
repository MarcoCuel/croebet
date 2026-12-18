import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createServer } from 'node:net';
import * as migrations from '../../apps/api/src/db/migrations.ts';
import { applyDeploymentMigrations, guardMatches, lockDeploymentDatabase, releaseRetention } from '../production.mjs';
import { freePort, running } from '../runtime.mjs';

test('parada manual adquire o lock de ciclo de vida antes de verificar partidas', async () => {
  const queries=[];
  const connection={query:async sql=>{queries.push(sql);return {rows:[{count:0}]};}};
  await guardMatches(connection);
  assert.match(queries[0],/pg_advisory_lock\(47851234\)/);
  assert.match(queries[1],/status='playing'/);
});
test('qualquer partida em andamento impede parada sem alterar dados', async () => {
  const queries=[];
  await assert.rejects(guardMatches({query:async sql=>{queries.push(sql);return {rows:[{count:2}]};}}),/2 partida.*recusada/);
  assert.equal(queries.length,2);
  assert.ok(queries.every(sql=>sql.startsWith('select ')));
});
test('deploy executa a migration de lobbies na sessão que detém os locks', async () => {
  const journal = JSON.parse(readFileSync(new URL('../../apps/api/drizzle/meta/_journal.json', import.meta.url), 'utf8'));
  const previousMigration = journal.entries.find(entry => entry.idx === 55);
  const queries = [];
  const connection = {
    async query(query) {
      const sql = typeof query === 'string' ? query : query.text;
      queries.push({connection: this, sql});
      return {rows: sql.startsWith('select id, hash, created_at') ? [{created_at: previousMigration.when}] : []};
    },
  };

  await lockDeploymentDatabase(connection, migrations);
  await applyDeploymentMigrations(connection, migrations, 'de ensaio');

  assert.equal(queries[0].sql, 'select pg_advisory_lock(47851233)');
  assert.equal(queries[1].sql, 'select pg_advisory_lock(47851234)');
  const begin = queries.findIndex(({sql}) => sql === 'begin');
  const lifecycleLock = queries.findIndex(({sql}) => sql.includes('pg_advisory_xact_lock(47851234)'));
  assert.ok(begin > 1 && lifecycleLock > begin);
  assert.equal(queries[lifecycleLock].connection, connection);
  assert.equal(queries.at(-1).sql, 'commit');
});
test('porta ocupada é recusada sem encerrar seu servidor', async t => {
  const server=createServer();await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>new Promise(done=>server.close(done)));
  await assert.rejects(freePort(server.address().port),/ocupada/);
  assert.equal(server.listening,true);
});
test('ausência de supervisor não é confundida com processo ativo', async t => {
  const root=mkdtempSync(join(tmpdir(),'croebet-control-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  assert.equal(await running(root),null);
});

test('retenção preserva a release ativa e duas publicadas com as mesmas migrations', t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-releases-')));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const id = number => `2026-12-01T00-00-0${number}-000Z-abcdef`;
  const write = (file, content) => {
    mkdirSync(dirname(file), {recursive:true});
    writeFileSync(file, content);
  };
  function makeRelease(number, {ready = false, build = true, sql = 'select 1;'} = {}) {
    const release = join(root, 'releases', id(number));
    write(join(release, 'release.json'), JSON.stringify({id:basename(release)}));
    write(join(release, 'apps/api/drizzle/meta/_journal.json'), '{"entries":[{"tag":"0000_initial"}]}');
    write(join(release, 'apps/api/drizzle/0000_initial.sql'), sql);
    if (ready) write(join(release, '.release-ready'), 'ready');
    if (build) {
      for (const file of ['apps/web/.next/BUILD_ID', 'apps/api/dist/main.js', 'apps/web/node_modules/next/dist/bin/next']) {
        write(join(release, file), 'build');
      }
    }
    return release;
  }

  const old = makeRelease(1, {ready:true});
  const legacy = makeRelease(2);
  const fallback = makeRelease(3, {ready:true});
  const incompatible = makeRelease(4, {ready:true, sql:'select 2;'});
  const active = makeRelease(5);
  const failed = makeRelease(6);
  const incomplete = makeRelease(7, {ready:true, build:false});
  const newer = makeRelease(8, {ready:true});
  const backup = join(root, 'backups', id(8), 'manifest.json');
  write(backup, JSON.stringify({release:legacy, databaseSHA256:'a'.repeat(64)}));
  symlinkSync(old, join(root, 'releases', id(9)));

  assert.deepEqual(releaseRetention(root, active), {
    keep:[active, fallback, legacy], remove:[newer, incomplete, failed, incompatible, old],
  });
  assert.deepEqual(releaseRetention(root, fallback), {
    keep:[fallback, legacy, old], remove:[newer, incomplete, failed, active, incompatible],
  });
  assert.deepEqual(releaseRetention(root, legacy), {keep:[legacy, old], remove:[]});
  assert.deepEqual(releaseRetention(root, incompatible), {keep:[incompatible], remove:[]});
  assert.throws(() => releaseRetention(root, incomplete), /release ativa inválidos/);
});

test('snapshot de backup permanece aberto até dump e manifesto terminarem e desfaz falhas', async () => {
  const { withBackupSnapshot } = await import('../production.mjs');
  const queries=[];
  const c={query:async sql=>{queries.push(sql);return {rows:[{snapshot:'00000001-1'}]};}};
  await withBackupSnapshot(c,async snapshot=>{
    assert.equal(snapshot,'00000001-1');
    assert.equal(queries.at(-1),'select pg_export_snapshot() as snapshot');
  });
  assert.deepEqual(queries,['begin isolation level repeatable read read only','select pg_export_snapshot() as snapshot','commit']);
  await assert.rejects(withBackupSnapshot(c,async()=>{throw Error('dump falhou');}),/dump falhou/);
  assert.equal(queries.at(-1),'rollback');
});
