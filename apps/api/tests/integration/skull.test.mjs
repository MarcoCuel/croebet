import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from '../../dist/db/client.js';
import { tokenHash } from '../../dist/modules/auth/security.js';
import { commandMatch, createMatch, inviteLobbyPlayer, lobbyAction, getRoomSync, advanceDeferredMatches, endTest } from '../../dist/modules/matches/service.js';
import { readMatchReplay } from '../../dist/modules/admin/match-history.js';

test('PostgreSQL Skull: lobby nativo, sigilo, recibos, espectador e humanos sem prazo sob concorrência', async t => {
 assert.ok(process.env.TEST_DATABASE_URL, 'Configure banco exclusivo de test.');
 const {pool}=createDatabase(process.env.TEST_DATABASE_URL);t.after(()=>pool.end());
 assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment,'test');
 const accounts=[];
 for(let n=0;n<4;n++){
  const name=`Skull_${randomUUID().replaceAll('-','').slice(0,12)}`;
  const user=(await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id",[name,n===0||n===3?'admin':'user'])).rows[0].id;
  const session=tokenHash(randomUUID());
  await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[session,user]);
  accounts.push([user,session]);
 }
 const [host]=accounts;
 const input={requestId:randomUUID(),game:'skull',capacity:3,options:{mode:'skull',brutal:false},development:true,entryAmount:0};
 await assert.rejects(createMatch(pool,...host,{...input,entryAmount:5}),{code:'TEST_ECONOMY'});
 const beta=await createMatch(pool,...accounts[1],{...input,development:false});
 assert.equal(beta.beta,true);
 await lobbyAction(pool,...accounts[1],beta.code,'close',{commandId:randomUUID(),expectedVersion:beta.version});
 const lobby=await createMatch(pool,...host,input);
 for(const guest of accounts.slice(1,3)){
  await inviteLobbyPlayer(pool,...host,lobby.code,guest[0]);
  await lobbyAction(pool,...guest,lobby.code,'join',{commandId:randomUUID()});
 }
 for(const [user] of accounts.slice(0,3))await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),lobby.id,user]);
 const read=async person=>(await getRoomSync(pool,person[0],lobby.code)).room;
 await lobbyAction(pool,...host,lobby.code,'start',{commandId:randomUUID(),expectedVersion:(await read(host)).version});
 const room=await read(host), seat=room.state.turn;
 const actor=accounts.find(a=>room.participants.find(p=>p.seat===seat).userId===a[0]);
 const other=accounts.find(a=>a!==actor);
 const own=await read(actor);
 await assert.rejects(read(accounts[3]),{code:"NOT_FOUND"});
 assert.equal(own.state.skull.ownHand.length,4);

 const command={commandId:randomUUID(),expectedVersion:own.version,action:{type:'social-choice',game:'skull',seat,key:own.state.choices[0].key}};
 await assert.rejects(commandMatch(pool,...other,lobby.code,command),{code:'NOT_YOUR_TURN'});
 assert.deepEqual(await commandMatch(pool,...actor,lobby.code,command),{ok:true});
 assert.deepEqual(await commandMatch(pool,...actor,lobby.code,command),{ok:true});
 const reconnect=await getRoomSync(pool,actor[0],lobby.code,own.version);
 assert.equal(reconnect.room.version,own.version+1);assert.equal(reconnect.reset,true);assert.deepEqual(reconnect.frames,[]);
 const stored=(await pool.query('select state,game_id from game_matches where id=$1',[lobby.id])).rows[0];
 stored.state.deadline=Date.now()-1000;stored.state.turnSeconds=15;
 await pool.query("update game_matches set state=$2,updated_at=clock_timestamp()-interval '2 seconds' where id=$1",[lobby.id,JSON.stringify(stored.state)]);
 await Promise.all([advanceDeferredMatches(pool),advanceDeferredMatches(pool)]);
 assert.equal((await read(host)).version,own.version+1);
 assert.equal((await read(host)).state.deadline,null);
 const replay=await readMatchReplay(pool,stored.game_id,lobby.id,0,100);
 assert.equal(replay.frames.length,2);
 assert.ok(replay.frames.every(f=>f.state.skull.ownHand.length===0&&f.state.skull.ownStack.length===0&&f.state.choices.length===0));
 await endTest(pool,...host,lobby.code,{commandId:randomUUID(),expectedVersion:(await read(host)).version});
 assert.equal((await read(host)).status,'abandoned');
 const bots=await createMatch(pool,...host,{...input,requestId:randomUUID(),bots:3,onlyBots:true});
 await lobbyAction(pool,...host,bots.code,'start',{commandId:randomUUID(),expectedVersion:bots.version});
 const spectator=(await getRoomSync(pool,host[0],bots.code)).room;
 assert.deepEqual(spectator.state.skull.ownHand,[]);assert.deepEqual(spectator.state.skull.ownStack,[]);assert.deepEqual(spectator.state.choices,[]);
 await endTest(pool,...host,bots.code,{commandId:randomUUID(),expectedVersion:spectator.version});
});
