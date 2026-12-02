import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import * as migrations from '../../apps/api/src/db/migrations.ts';
import { applyDeploymentMigrations, guardMatches, lockDeploymentDatabase } from '../production.mjs';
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
