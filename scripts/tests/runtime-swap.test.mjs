import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { control, running, delay } from '../runtime.mjs';

async function port() {
  const server=createServer();await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const value=server.address().port;await new Promise(done=>server.close(done));return value;
}
async function until(check) {
  for(let n=0;n<100;n++){const value=await check();if(value)return value;await delay(100);}
  throw Error('Supervisor sintético não respondeu.');
}
test('troca drena aplicações, mantém o túnel e só confirma a candidata pronta', {timeout:30000}, async t=>{
  const root=realpathSync(mkdtempSync('/tmp/croebet-swap-')),home=join(root,'shared');
  mkdirSync(home);mkdirSync(join(root,'bin'));
  const write=(file,value)=>{mkdirSync(join(file,'..'),{recursive:true});writeFileSync(file,value);};
  write(join(home,'api.env'),'APP_ENV=production\n');write(join(home,'web.env'),'');
  write(join(home,'tunnel-token'),'synthetic');
  const tunnelPid=join(root,'tunnel.pid');
  writeFileSync(join(root,'bin/cloudflared'),`#!${process.execPath}\nrequire('node:fs').appendFileSync(${JSON.stringify(tunnelPid)},String(process.pid)+'\\n');setInterval(()=>{},1000);`,{mode:0o700});
  const ports={api:await port(),web:await port()};
  const old=join(root,'releases','old'),next=join(root,'releases','next'),broken=join(root,'releases','broken');
  for(const [release,id] of [[old,'old'],[next,'next']]){
    write(join(release,'release.json'),JSON.stringify({id}));
    const server=`const http=require('node:http');const s=http.createServer((_,r)=>r.end('ok'));s.listen(PORT,'127.0.0.1');process.on('SIGTERM',()=>setTimeout(()=>s.close(()=>process.exit(0)),300));`;
    write(join(release,'apps/api/dist/main.js'),server.replace('PORT','Number(process.env.API_PORT)'));
    write(join(release,'apps/web/node_modules/next/dist/bin/next'),server.replace('PORT',String(ports.web)));
  }
  write(join(broken,'release.json'),JSON.stringify({id:'broken'}));
  write(join(broken,'apps/api/dist/main.js'),'process.exit(1)');
  write(join(broken,'apps/web/node_modules/next/dist/bin/next'),'process.exit(1)');
  const launcher=join(root,'launch.mjs');
  writeFileSync(launcher,`import {supervise} from ${JSON.stringify(new URL('../runtime.mjs',import.meta.url).href)};await supervise('production',${JSON.stringify(home)},${JSON.stringify(old)},false,${JSON.stringify(ports)});`);
  const child=spawn(process.execPath,[launcher],{env:{...process.env,PATH:join(root,'bin')+':'+process.env.PATH},stdio:'ignore'});
  t.after(async()=>{if(child.exitCode===null){const exit=once(child,'exit');await control(home,{command:'stop'}).catch(()=>child.kill());await exit;}rmSync(root,{recursive:true,force:true});});
  await until(async()=> (await running(home))?.ready);
  await until(()=>{try{return readFileSync(tunnelPid,'utf8');}catch{return false;}});
  const pid=readFileSync(tunnelPid,'utf8');
  await assert.rejects(control(home,{command:'resume',release:next}),/drenadas/);
  // The rejected resume must leave the current applications serving.
  assert.equal((await running(home)).ready,true);
  const begin=Date.now();await control(home,{command:'pause'});
  assert.ok(Date.now()-begin>=250);
  const paused=await running(home);assert.equal(paused.paused,true);assert.equal(paused.ready,false);assert.equal(paused.tunnel,true);
  await assert.rejects(control(home,{command:'resume',release:root}),/Release inválida/);
  await assert.rejects(control(home,{command:'resume',release:broken}),/encerrou durante/);
  assert.equal((await running(home)).paused,true);
  assert.equal((await running(home)).tunnel,true);
  await control(home,{command:'resume',release:next});
  const resumed=await running(home);assert.equal(resumed.release,next);assert.equal(resumed.ready,true);assert.equal(resumed.paused,false);
  assert.equal(readFileSync(tunnelPid,'utf8'),pid);
});
