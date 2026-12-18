import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, openSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import pg from '../../apps/api/node_modules/pg/lib/index.js';
import { withBackupSnapshot, facts, activeMatchDigest } from '../production.mjs';

function docker(args, stdio=['ignore','pipe','pipe']) {
  return new Promise((resolve,reject)=>{
    const child=spawn('docker',args,{stdio});
    child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(`Docker sintético falhou (${code}).`)));
  });
}
test('backup online restaura a mesma fotografia mesmo com escrita confirmada durante o dump',async t=>{
  const url=new URL(process.env.TEST_DATABASE_URL),container=process.env.TEST_RECOVERY_CONTAINER;
  assert.equal(url.hostname,'127.0.0.1');assert.match(url.pathname,/test$/);
  assert.match(container??'',/^croebet-[a-z0-9-]*test[a-z0-9-]*$/);
  let c;
  const pool=new pg.Pool({connectionString:url.href});t.after(async()=>{c?.release();await pool.end();});
  assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment,'test');
  c=await pool.connect();
  const root=mkdtempSync(join(tmpdir(),'croebet-online-backup-test-')),file=join(root,'database.dump');
  const user=decodeURIComponent(url.username),id=randomUUID();
  let before,digest;
  await withBackupSnapshot(c,async snapshot=>{
    before=await facts(c);digest=await activeMatchDigest(c);
    // Simulates a player writing after the backup snapshot was established.
    await pool.query("insert into users(id,username,display_name,password_hash) values($1,$2,'Backup sintético','test')",[id,'Online_'+id.replaceAll('-','').slice(0,12)]);
    const fd=openSync(file,'wx',0o600);
    try{await docker(['exec',container,'pg_dump','-U',user,'-d',url.pathname.slice(1),'--snapshot='+snapshot,'--format=custom','--no-owner','--no-acl'],['ignore',fd,'pipe']);}finally{closeSync(fd);}
    assert.deepEqual(await facts(c),before);
  });
  assert.equal((await pool.query('select id from users where id=$1',[id])).rowCount,1);
  const target='croebet_online_'+randomUUID().replaceAll('-','')+'_test';
  await docker(['exec',container,'createdb','-U',user,target]);
  const fd=openSync(file,'r');
  try{await docker(['exec','-i',container,'pg_restore','-U',user,'-d',target,'--no-owner','--no-acl','--exit-on-error'],[fd,'pipe','pipe']);}finally{closeSync(fd);}
  url.pathname='/'+target;const restored=new pg.Pool({connectionString:url.href});t.after(()=>restored.end());
  assert.deepEqual(await facts(restored),before);assert.equal(await activeMatchDigest(restored),digest);
  assert.equal((await restored.query('select id from users where id=$1',[id])).rowCount,0);
  t.diagnostic(`Backup e restauração sintéticos preservados em ${root}; banco ${target}.`);
});
