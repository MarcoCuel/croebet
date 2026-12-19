import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createDatabase } from '../../dist/db/client.js';
import { tokenHash } from '../../dist/modules/auth/security.js';
import { createMatch, inviteLobbyPlayer, lobbyAction, getRoomSync, advanceDeferredMatches } from '../../dist/modules/matches/service.js';
import { createLove, applyLove } from '../../dist/modules/games/love-letter/engine.js';

test('PostgreSQL Love Letter: prazo persistido, legado e resolução concorrente única', async t => {
 assert.ok(process.env.TEST_DATABASE_URL,'Configure banco exclusivo de test.');
 const {pool}=createDatabase(process.env.TEST_DATABASE_URL);t.after(()=>pool.end());
 assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment,'test');
 const users=[],sessions=[];
 for(let n=0;n<2;n++){
  const name=`LoveClock_${randomUUID().replaceAll('-','').slice(0,12)}`;
  users.push((await pool.query("insert into users(username,display_name,password_hash,role) values($1,$1,'test',$2) returning id",[name,n?'user':'admin'])).rows[0].id);
  sessions.push(tokenHash(randomUUID()));
  await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[sessions[n],users[n]]);
 }
 const room=await createMatch(pool,users[0],sessions[0],{requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode:'modern',brutal:false},development:true,entryAmount:0});
 await inviteLobbyPlayer(pool,users[0],sessions[0],room.code,users[1]);
 await lobbyAction(pool,users[1],sessions[1],room.code,'join',{commandId:randomUUID()});
 for(const user of users)await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,user]);
 const ready=(await getRoomSync(pool,users[0],room.code)).room;
 await lobbyAction(pool,users[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:ready.version});
 const state=createLove(users.map((_,i)=>({name:`P${i}`,kind:'human'})),'modern');
 state.turn=0;state.players[0].hand=[2,9];state.players[1].hand=[3];
 const pending=applyLove(state,{type:'play',card:2,target:1});
 await pool.query("update game_matches set state=$2,updated_at=clock_timestamp()-interval '2 seconds' where id=$1",[room.id,JSON.stringify(pending)]);
 const before=(await getRoomSync(pool,users[0],room.code)).room;
 assert.equal(before.state.inspection.deadline,pending.inspection.deadline);
 await advanceDeferredMatches(pool);
 assert.equal((await getRoomSync(pool,users[0],room.code)).room.version,before.version);
 pending.inspection.deadline=Date.now()-1000;
 await pool.query("update game_matches set state=$2,updated_at=clock_timestamp()-interval '2 seconds' where id=$1",[room.id,JSON.stringify(pending)]);
 await Promise.all([advanceDeferredMatches(pool),advanceDeferredMatches(pool)]);
 const after=(await getRoomSync(pool,users[0],room.code)).room;
 assert.equal(after.version,before.version+1);assert.equal(after.state.inspection,null);
 const frames=(await getRoomSync(pool,users[0],room.code,before.version)).frames;
 assert.equal(frames.length,1);assert.ok(frames[0].state.players.every(p=>p.hand===null));
 delete pending.inspection.deadline;
 await pool.query("update game_matches set state=$2,updated_at=clock_timestamp()-interval '31 seconds' where id=$1",[room.id,JSON.stringify(pending)]);
 await advanceDeferredMatches(pool);
 assert.equal((await getRoomSync(pool,users[0],room.code)).room.version,after.version+1);
});
