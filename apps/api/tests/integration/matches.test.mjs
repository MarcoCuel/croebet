import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createDatabase } from "../../dist/db/client.js";
import { changeCasualSeat, createMatch, proposeRematch, commandMatch, getMatch, getFinishedMatchReplay, getRoomSync, inviteLobbyPlayer, listMatches, listLobbies, lobbyAction, kickMatch, listPersonalMatches } from "../../dist/modules/matches/service.js";
import { readAccountHistory } from "../../dist/modules/auth/account-history.js";
import { readGameHistory, readOwnMatchReplay } from "../../dist/modules/admin/match-history.js";
import { createApp } from "../../dist/app.js";
import { authRoutes } from "../../dist/modules/auth/routes.js";
import { csrfToken, tokenHash, newToken } from "../../dist/modules/auth/security.js";
import { io } from "socket.io-client";
import { setTimeout as delay } from "node:timers/promises";
import { botAction } from "../../dist/modules/games/flip7/engine.js";

const wire=value=>JSON.parse(JSON.stringify(value));

async function environment(t) {
  if(!process.env.TEST_DATABASE_URL)throw Error("Configure TEST_DATABASE_URL para banco isolado, migrado e identificado como test.");
  const {pool}=createDatabase(process.env.TEST_DATABASE_URL),actors=[],sessions=[],tokens=[],cleanup=[];
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment,"test");
  t.after(async()=>{try{for(const close of cleanup.reverse())await close();await pool.query("delete from game_matches where id in (select match_id from game_match_players where user_id=any($1::uuid[])) or created_by=any($1::uuid[])",[actors]);await pool.query("delete from sessions where user_id=any($1::uuid[])",[actors]);await pool.query("delete from users where id=any($1::uuid[])",[actors]);}finally{await pool.end();}});
  for(let i=0;i<4;i++){
    actors.push((await pool.query("insert into users(username,display_name,password_hash) values($1,$1,'test') returning id",[`Match_${randomBytes(6).toString("hex")}`])).rows[0].id);
    tokens.push(newToken());sessions.push(tokenHash(tokens[i]));
    await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')",[sessions[i],actors[i]]);
  }
  const createFor=async(index,capacity=6)=>{const room=await createMatch(pool,actors[index],sessions[index],{requestId:randomUUID(),game:"flip7",capacity,options:{mode:"vengeance",brutal:true}});await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[index]]);return room;};
  const create=capacity=>createFor(0,capacity);
  const lobby=async(code,index,action,extra={})=>{
    const room=await lobbyAction(pool,actors[index],sessions[index],code,action,{commandId:randomUUID(),...extra});
    if(action==="join")await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[index]]);
    return room;
  };
  return {pool,actors,sessions,tokens,create,createFor,lobby,cleanup};
}
test("PostgreSQL: lobby, mínimo/capacidade, host, contas individuais e recuperação de eventos",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create();
 assert.equal(room.status,"lobby");assert.equal(room.capacity,6);assert.equal(room.state,null);
 assert.ok((await listLobbies(pool,actors[0])).items.some(r=>r.id===room.id));
 assert.equal((await getMatch(pool,actors[2],room.code)).status,"lobby");
 await assert.rejects(lobby(room.code,0,"start",{expectedVersion:1}),{code:"NOT_ENOUGH_PLAYERS"});
 const joined=await lobby(room.code,1,"join");
 await assert.rejects(lobby(room.code,1,"start",{expectedVersion:joined.version}),{code:"HOST_ONLY"});
 await assert.rejects(lobby(room.code,0,"start",{expectedVersion:1}),{code:"VERSION_CONFLICT"});
 const started=await lobby(room.code,0,"start",{expectedVersion:joined.version});
 assert.equal(started.status,"playing");assert.equal(started.state.players.length,2);assert.equal(started.capacity,6);
 assert.ok(started.state.players.every(p=>p.kind==="human"));
 assert.equal((await listLobbies(pool,actors[0])).items.some(r=>r.id===room.id),false);
 for(const actor of actors.slice(0,2))assert.ok((await listMatches(pool,actor)).items.some(m=>m.id===room.id));
 assert.equal((await getMatch(pool,null,room.code)).status,"playing");
 assert.ok((await listMatches(pool,null)).items.some(m=>m.id===room.id));
 const summary=(await listMatches(pool,null)).items.find(m=>m.id===room.id);
 assert.equal(summary.round,started.state.round);
 assert.deepEqual(new Set(summary.controllerIds),new Set(actors.slice(0,2)));
 assert.equal("state" in summary,false);

 await assert.rejects(lobby(room.code,2,"join"),{code:"LOBBY_CLOSED"});
 const sync=await getRoomSync(pool,actors[1],room.code,joined.version);
 assert.equal(sync.reset,false);assert.equal(sync.frames[0].action.type,"start");assert.equal(sync.frames.at(-1).version,started.version);
 const state=(await pool.query("select state from game_matches where id=$1",[room.id])).rows[0].state;
 const seat=state.bonusChoice ?? state.pending?.source ?? state.turn;
 const actor=actors.indexOf(started.participants.find(p=>p.seat===seat).userId),other=actor===0?1:0;
 const command={commandId:randomUUID(),expectedVersion:started.version,action:botAction(state)};
 await assert.rejects(commandMatch(pool,actors[other],sessions[other],room.code,command),{code:"NOT_YOUR_TURN"});
 const replies=await Promise.all([1,2].map(()=>commandMatch(pool,actors[actor],sessions[actor],room.code,command)));
 assert.deepEqual(wire(replies[0]),wire(replies[1]));
 await assert.rejects(commandMatch(pool,actors[actor],sessions[actor],room.code,{...command,expectedVersion:command.expectedVersion+1}),{code:"IDEMPOTENCY_CONFLICT"});
 await assert.rejects(commandMatch(pool,actors[actor],sessions[actor],room.code,{...command,commandId:randomUUID()}),{code:"VERSION_CONFLICT"});
 const catchup=await getRoomSync(pool,actors[other],room.code,started.version);
 assert.equal(catchup.reset,false);assert.deepEqual(wire(catchup.frames),wire(replies[0].frames));
 assert.equal(JSON.stringify(catchup).includes('"deck"'),false);assert.equal(JSON.stringify(catchup).includes('"seed"'),false);
 await pool.query("delete from game_match_events where match_id=$1 and version=$2",[room.id,catchup.frames[0].version]);
 assert.equal((await getRoomSync(pool,actors[actor],room.code,started.version)).reset,true);
});
test("PostgreSQL: várias filas por conta e um lobby entre modalidades e jogos, inclusive com criação concorrente",async t=>{
 const {pool,actors,sessions,lobby,createFor}=await environment(t);
 const input=()=>({requestId:randomUUID(),game:"flip7",capacity:6,options:{mode:"classic",brutal:false}});
 const first=input(),second={...input(),casual:true};
 const attempts=await Promise.allSettled([first,second].map(data=>createMatch(pool,actors[0],sessions[0],data)));
 assert.equal(attempts.filter(result=>result.status==="fulfilled").length,1);
 assert.equal(attempts.find(result=>result.status==="rejected").reason.code,"LOBBY_EXISTS");
 const room=attempts.find(result=>result.status==="fulfilled").value;
 assert.deepEqual(await createMatch(pool,actors[0],sessions[0],attempts[0].status==="fulfilled"?first:second),room);
 assert.equal((await listLobbies(pool,actors[0])).owned.id,room.id);
 await assert.rejects(createMatch(pool,actors[0],sessions[0],{
  requestId:randomUUID(),game:"hexisland",casual:true,capacity:4,options:{mode:"hexisland"},
 }),{code:"LOBBY_EXISTS"});
 const other=await createFor(2);
 await lobby(other.code,0,"join");await lobby(room.code,1,"join");
 const own=await createFor(1);
 assert.equal((await listLobbies(pool,actors[1])).owned.code,own.code);
 assert.equal((await listLobbies(pool,actors[0])).joined.length,2);
 assert.equal((await listLobbies(pool,actors[1])).joined.length,2);
 const race=await Promise.allSettled([createFor(3),lobby(other.code,3,"join")]);
 assert.ok(race.every(result=>result.status==="fulfilled"));
 await assert.rejects(pool.query("update game_matches set owner_id=$2 where id=$1",[other.id,actors[1]]),{code:"23505",constraint:"match_open_lobby_owner_game"});
 await lobby(room.code,2,"join");await lobby(room.code,3,"join");
 await lobby(room.code,2,"leave");
 assert.equal((await getMatch(pool,actors[1],room.code)).hostId,actors[0]);
 await lobby(room.code,0,"leave");
 assert.equal((await listLobbies(pool,actors[0])).owned,null);
 await assert.rejects(getMatch(pool,actors[1],room.code),{code:"NOT_FOUND"});
 assert.equal((await pool.query("select lobby_closed_reason from game_matches where id=$1",[room.id])).rows[0].lobby_closed_reason,"no-eligible-host");
 assert.deepEqual((await pool.query("select user_id from game_match_players where match_id=$1 order by joined_at,seat",[room.id])).rows.map(p=>p.user_id),[actors[1],actors[3]]);
 assert.equal((await listLobbies(pool,actors[1])).owned.code,own.code);
 const newOwn=await createFor(0);
 assert.equal((await listLobbies(pool,actors[0])).owned.code,newOwn.code);
});

test("PostgreSQL: host pula quem já hospeda, transfere por entrada e pode encerrar sem transferir", async t => {
 const {pool,actors,sessions,createFor,lobby}=await environment(t);
 const room=await createFor(0);
 const existing=await createFor(1);
 for(const index of [1,3,2])await lobby(room.code,index,"join");
 await pool.query("delete from match_presence where match_id=$1 and user_id=$2",[room.id,actors[3]]);
 const transferred=await lobby(room.code,0,"leave");
 assert.equal(transferred.hostId,actors[3]);
 assert.equal((await listLobbies(pool,actors[3])).owned.code,room.code);
 assert.equal((await listLobbies(pool,actors[1])).owned.code,existing.code);
 await assert.rejects(createFor(3),{code:"LOBBY_EXISTS"});

 const close={commandId:randomUUID(),expectedVersion:transferred.version};
 await assert.rejects(lobby(room.code,1,"close",close),{code:"HOST_ONLY"});
 await assert.rejects(lobby(room.code,3,"close",{expectedVersion:transferred.version-1}),{code:"VERSION_CONFLICT"});
 const closed=await lobby(room.code,3,"close",close);
 assert.deepEqual(closed,{code:room.code,status:"closed"});
 assert.deepEqual(await lobbyAction(pool,actors[3],sessions[3],room.code,"close",close),closed);
 assert.deepEqual((await pool.query("select owner_id,lobby_closed_reason from game_matches where id=$1",[room.id])).rows[0],{owner_id:actors[3],lobby_closed_reason:"host-closed"});
 assert.equal((await createFor(2)).status,"lobby");
});

test("PostgreSQL: criação casual concorrente com transferência competitiva mantém um lobby para o candidato", async t => {
 const {pool,actors,sessions,createFor,lobby}=await environment(t);
 const room=await createFor(0);
 await lobby(room.code,1,"join");
 await lobby(room.code,2,"join");
 const [created,left]=await Promise.allSettled([
  createMatch(pool,actors[1],sessions[1],{requestId:randomUUID(),game:"hexisland",casual:true,capacity:4,options:{mode:"hexisland"}}),
  lobby(room.code,0,"leave"),
 ]);
 assert.equal(left.status,"fulfilled");
 if(created.status==="fulfilled")assert.equal(left.value.hostId,actors[2]);
 else{
  assert.equal(created.reason.code,"LOBBY_EXISTS");
  assert.equal(left.value.hostId,actors[1]);
 }
 assert.equal((await pool.query("select count(*)::int n from game_matches where owner_id=$1 and status='lobby' and not development",[actors[1]])).rows[0].n,1);
});

test("PostgreSQL: bots e convites pendentes não recebem propriedade do lobby", async t => {
 const {pool,actors,sessions,lobby}=await environment(t);
 const {inviteLobbyPlayer}=await import('../../dist/modules/matches/service.js');
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const room=await createMatch(pool,actors[0],sessions[0],{
  requestId:randomUUID(),game:"flip7",capacity:4,options:{mode:"classic",brutal:false},development:true,bots:1,
 });
 await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
 assert.equal((await lobby(room.code,0,"leave")).status,"closed");
 assert.equal((await pool.query("select count(*)::int n from game_match_invitations where match_id=$1",[room.id])).rows[0].n,0);
 assert.equal((await pool.query("select lobby_closed_reason from game_matches where id=$1",[room.id])).rows[0].lobby_closed_reason,"no-eligible-host");
});

test("PostgreSQL: migration transfere ou encerra lobbies duplicados preservando registros", async t => {
 const {pool,actors,createFor}=await environment(t);
 const original=await createFor(0);
 await createFor(1);
 const migration=await readFile(new URL("../../drizzle/0056_lobby_ownership.sql",import.meta.url),"utf8");
 const client=await pool.connect();
 try{
  await client.query("begin");
  await client.query("select pg_advisory_xact_lock(47851234)");
  await client.query("drop index match_open_lobby_owner_game; drop trigger notify_lobby_closed on game_matches; drop function notify_lobby_closed()");
  async function duplicate(offset, roster){
   const code=randomBytes(6).toString("hex").toUpperCase();
   const {rows:[{id}]}=await client.query(`insert into game_matches
     (code,game_id,game_slug,owner_id,created_by,capacity,options,rules_version,version,status,creation_request_id,creation_hash,creation_response,created_at)
     select $2,game_id,game_slug,owner_id,created_by,capacity,options,rules_version,version,status,$3,creation_hash,creation_response,created_at+$4::int*interval '1 second'
     from game_matches where id=$1 returning id`,[original.id,code,randomUUID(),offset]);
   for(const [seat,actor] of roster.entries())await client.query(`insert into game_match_players (match_id,seat,user_id,controller_id,name,kind)
     values ($1,$2,$3,$3,$4,'user')`,[id,seat,actor,`Pessoa ${seat}`]);
   return id;
  }
  const transferred=await duplicate(1,[actors[0],actors[1],actors[2]]);
  const closed=await duplicate(2,[actors[0],actors[1],actors[2]]);
  await client.query(migration);
  const {rows}=await client.query("select id,owner_id,status,lobby_closed_reason from game_matches where id=any($1::uuid[]) order by created_at",[[original.id,transferred,closed]]);
  assert.deepEqual(rows,[
   {id:original.id,owner_id:actors[0],status:"lobby",lobby_closed_reason:null},
   {id:transferred,owner_id:actors[2],status:"lobby",lobby_closed_reason:null},
   {id:closed,owner_id:actors[0],status:"abandoned",lobby_closed_reason:"duplicate-owner"},
  ]);
  assert.equal((await client.query("select count(*)::int n from game_match_players where match_id=$1",[closed])).rows[0].n,3);
 }finally{
  await client.query("rollback");
  client.release();
 }
});

test("PostgreSQL: iniciar preserva as outras salas, hosts e reservas e permite criar e entrar de novo",async t=>{
 const {pool,actors,sessions,lobby,createFor}=await environment(t);
 const {inviteLobbyPlayer}=await import("../../dist/modules/matches/service.js");
 const old=await createFor(0);await lobby(old.code,3,"join");
 await inviteLobbyPlayer(pool,actors[0],sessions[0],old.code,actors[1]);
 const solo=await createFor(1),winner=await createFor(2);
 await lobby(winner.code,0,"join");const ready=await lobby(winner.code,1,"join");
 const input={commandId:randomUUID(),expectedVersion:ready.version};
 const started=await lobbyAction(pool,actors[2],sessions[2],winner.code,"start",input);
 assert.equal(started.status,"playing");
 const remaining=await getMatch(pool,actors[3],old.code);
 assert.deepEqual(remaining.participants.map(p=>p.userId),[actors[0],actors[3]]);
 assert.equal(remaining.hostId,actors[0]);
 assert.deepEqual(remaining.pendingInvitations.map(p=>p.userId),[actors[1]]);
 assert.equal((await getMatch(pool,actors[1],solo.code)).status,"lobby");
 assert.equal((await listLobbies(pool,actors[0])).owned.code,old.code);
 assert.equal((await listLobbies(pool,actors[1])).owned.code,solo.code);
 assert.deepEqual(wire(await lobbyAction(pool,actors[2],sessions[2],winner.code,"start",input)),wire(started));
 assert.equal((await getMatch(pool,actors[3],old.code)).version,remaining.version);
 await assert.rejects(createFor(0),{code:"LOBBY_EXISTS"});
 assert.equal((await createFor(2)).status,"lobby");
 assert.ok((await lobby(old.code,1,"join")).participants.some(p=>p.userId===actors[1]));
 assert.equal((await getMatch(pool,actors[1],winner.code)).status,"playing");
});

test("PostgreSQL: duas mesas do mesmo jogo iniciam com a mesma pessoa e preservam as decisões separadas", async t => {
 const {pool,actors,sessions,lobby,createFor}=await environment(t);
 const first=await createFor(0), second=await createFor(2);
 const rooms=await Promise.all([lobby(first.code,1,"join"),lobby(second.code,1,"join")]);
 const started=await Promise.all(rooms.map((room,i)=>lobby(room.code,i*2,"start",{expectedVersion:room.version})));
 assert.ok(started.every(room=>room.status==="playing"));
 const personal=await listPersonalMatches(pool,actors[1]);
 assert.deepEqual(new Set(personal.items.map(room=>room.code)),new Set([first.code,second.code]));
 await commandMatch(pool,actors[1],sessions[1],first.code,{commandId:randomUUID(),expectedVersion:started[0].version},true);
 assert.deepEqual((await listPersonalMatches(pool,actors[1])).items.map(room=>room.code),[second.code]);
 assert.deepEqual(wire(await getMatch(pool,actors[2],second.code)),wire(started[1]));
});

test("PostgreSQL: salas sem participantes em comum podem iniciar simultaneamente",async t=>{
 const {pool,actors,sessions,lobby,createFor}=await environment(t);
 const a=await createFor(0),b=await createFor(2);
 const ra=await lobby(a.code,1,"join"),rb=await lobby(b.code,3,"join");
 const results=await Promise.all([{room:ra,actor:0},{room:rb,actor:2}].map(({room,actor})=>lobbyAction(pool,actors[actor],sessions[actor],room.code,"start",{commandId:randomUUID(),expectedVersion:room.version})));
 assert.ok(results.every(room=>room.status==="playing"));
 for(const [actor,code] of [[0,a.code],[1,a.code],[2,b.code],[3,b.code]])assert.equal((await listLobbies(pool,actors[actor])).active.code,code);
});

test("PostgreSQL: falha no início preserva o lobby e as demais filas",async t=>{
 const {pool,actors,sessions,lobby,createFor}=await environment(t);
 const {inviteLobbyPlayer}=await import("../../dist/modules/matches/service.js");
 const a=await createFor(0),b=await createFor(2);
 const ra=await lobby(a.code,1,"join");await lobby(b.code,1,"join");
 await inviteLobbyPlayer(pool,actors[2],sessions[2],b.code,actors[0]);
 const before=wire(await getMatch(pool,null,b.code));
 const failingPool={connect:async()=>{const client=await pool.connect();return {query:(sql,args)=>sql.startsWith("insert into game_match_events")?Promise.reject(Error("event failure")):client.query(sql,args),release:()=>client.release()};}};
 await assert.rejects(lobbyAction(failingPool,actors[0],sessions[0],a.code,"start",{commandId:randomUUID(),expectedVersion:ra.version}),/event failure/);
 assert.deepEqual(wire(await getMatch(pool,null,b.code)),before);
 assert.equal((await getMatch(pool,null,a.code)).status,"lobby");
});

test("PostgreSQL: capacidade concorrente, transferência de host, compactação e fechamento",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create(2);
 const results=await Promise.allSettled([1,2].map(i=>lobby(room.code,i,"join")));
 assert.equal(results.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(results.find(r=>r.status==="rejected").reason.code,"LOBBY_FULL");
 const joined=await getMatch(pool,actors[0],room.code),survivor=joined.participants.find(p=>p.userId!==actors[0]);
 const next=await lobby(room.code,0,"leave");assert.equal(next.hostId,survivor.userId);
 const rejoined=await lobby(room.code,0,"join");
 const started=await lobby(room.code,actors.indexOf(next.hostId),"start",{expectedVersion:rejoined.version});
 assert.deepEqual(started.participants.map(p=>p.seat),[0,1]);assert.equal(started.participants[0].userId,survivor.userId);
 let closing=started;
 for(const person of started.participants){const index=actors.indexOf(person.userId);closing=(await commandMatch(pool,person.userId,sessions[index],room.code,{commandId:randomUUID(),expectedVersion:closing.version},true)).match;}
 const alone=await create();assert.equal((await lobby(alone.code,0,"leave")).status,"closed");
 await assert.rejects(getMatch(pool,actors[0],alone.code),{code:"NOT_FOUND"});
 const input={requestId:randomUUID(),game:"flip7",capacity:3,options:{mode:"classic",brutal:false}};
 const original=await createMatch(pool,actors[0],sessions[0],input);
 await lobby(original.code,1,"join");await lobby(original.code,0,"leave");
 assert.deepEqual(await createMatch(pool,actors[0],sessions[0],input),original);
 await assert.rejects(createMatch(pool,actors[0],sessions[0],{...input,capacity:4}),{code:"IDEMPOTENCY_CONFLICT"});
});
test("PostgreSQL: só o host edita lobby aberto, preservando ocupação, versão e idempotência",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create(6);
 await lobby(room.code,1,"join");
 const joined=await lobby(room.code,2,"join");
 const input={commandId:randomUUID(),expectedVersion:joined.version,capacity:4,options:{mode:"classic",brutal:false}};
 await assert.rejects(lobbyAction(pool,actors[1],sessions[1],room.code,"update",input),{code:"HOST_ONLY"});
 await assert.rejects(lobbyAction(pool,actors[0],sessions[0],room.code,"update",{...input,expectedVersion:1}),{code:"VERSION_CONFLICT"});
 const updated=await lobbyAction(pool,actors[0],sessions[0],room.code,"update",input);
 assert.equal(updated.capacity,4);assert.deepEqual(updated.options,input.options);assert.equal(updated.version,joined.version+1);
 assert.deepEqual(updated.participants,joined.participants);
 assert.deepEqual(await lobbyAction(pool,actors[0],sessions[0],room.code,"update",input),updated);
 await assert.rejects(lobbyAction(pool,actors[0],sessions[0],room.code,"update",{...input,capacity:5}),{code:"IDEMPOTENCY_CONFLICT"});
 assert.equal((await listLobbies(pool,actors[0])).items.find(r=>r.id===room.id).capacity,4);
 const started=await lobby(room.code,0,"start",{expectedVersion:updated.version});
 assert.equal(started.state.mode,"classic");assert.equal(started.state.brutal,false);
 await assert.rejects(lobbyAction(pool,actors[0],sessions[0],room.code,"update",{...input,commandId:randomUUID(),expectedVersion:started.version}),{code:"LOBBY_CLOSED"});
});
test("PostgreSQL: reduzir capacidade remove os últimos participantes, preserva host e recibo",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create(6);
 await lobby(room.code,1,"join");await lobby(room.code,2,"join");
 const full=await lobby(room.code,3,"join");
 const input={commandId:randomUUID(),expectedVersion:full.version,capacity:2,options:full.options,entryAmount:0};
 const reduced=await lobbyAction(pool,actors[0],sessions[0],room.code,"update",input);
 assert.equal(reduced.capacity,2);
 assert.deepEqual(reduced.participants.map(p=>p.userId),actors.slice(0,2));
 assert.deepEqual(reduced.participants.map(p=>p.seat),[0,1]);
 assert.deepEqual(await lobbyAction(pool,actors[0],sessions[0],room.code,"update",input),reduced);
 assert.equal((await listPersonalMatches(pool,actors[3])).items.some(item=>item.code===room.code),false);
 const grown=await lobby(room.code,0,"update",{expectedVersion:reduced.version,capacity:3,options:reduced.options,entryAmount:0});
 const rejoined=await lobby(room.code,3,"join");
 assert.equal(grown.capacity,3);assert.deepEqual(rejoined.participants.map(p=>p.seat),[0,1,2]);
 // Ownership may belong to a later seat: it must survive a reduction too.
 await pool.query("update game_matches set owner_id=$2 where id=$1",[room.id,actors[3]]);
 const retained=await lobby(room.code,3,"update",{expectedVersion:rejoined.version,capacity:2,options:rejoined.options,entryAmount:0});
 assert.equal(retained.hostId,actors[3]);
 assert.deepEqual(retained.participants.map(p=>p.userId),[actors[0],actors[3]]);
 assert.deepEqual(retained.participants.map(p=>p.seat),[0,1]);
});

test("PostgreSQL: modo e capacidade reduzem bots e convites em ambos os jogos",async t=>{
 const {pool,actors,sessions,lobby}=await environment(t);
 const {inviteLobbyPlayer}=await import('../../dist/modules/matches/service.js');
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 for(const game of ["flip7","love-letter"]){
  const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game,capacity:6,options:{mode:game==="love-letter"?"modern":"classic",brutal:false},development:true,bots:2,entryAmount:0});
  await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
  await lobby(room.code,1,"join");
  await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[2]);
  const before=await getMatch(pool,actors[0],room.code);
  const reduced=await lobby(room.code,0,"update",{expectedVersion:before.version,capacity:4,options:{mode:"classic",brutal:false},entryAmount:0});
  assert.equal(reduced.bots,1);assert.equal(reduced.pendingInvitations.length,1);
  assert.equal(reduced.capacity,4);assert.equal(reduced.options.mode,"classic");
  const smaller=await lobby(room.code,0,"update",{expectedVersion:reduced.version,capacity:2,options:reduced.options,entryAmount:0});
  assert.equal(smaller.bots,0);assert.equal(smaller.pendingInvitations.length,0);
  assert.deepEqual(smaller.participants.map(p=>p.userId),actors.slice(0,2));
  const persisted=await getMatch(pool,actors[0],room.code);
  assert.equal(persisted.bots,0);assert.equal(persisted.capacity,2);
  await lobby(room.code,0,"close",{expectedVersion:persisted.version});
 }
 const bots=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:"love-letter",capacity:6,options:{mode:"modern",brutal:false},development:true,bots:6,onlyBots:true,entryAmount:0});
 const reduced=await lobby(bots.code,0,"update",{expectedVersion:bots.version,capacity:2,options:{mode:"classic",brutal:false},entryAmount:0});
 assert.equal(reduced.bots,2);assert.equal(reduced.participants.length,0);assert.equal(reduced.onlyBots,true);
});
test("PostgreSQL: rollback, sessão revogada e abandono individual",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create();
 const joined=await lobby(room.code,1,"join"),started=await lobby(room.code,0,"start",{expectedVersion:joined.version});
 const state=(await pool.query("select state from game_matches where id=$1",[room.id])).rows[0].state;
 const seat=state.bonusChoice ?? state.pending?.source ?? state.turn,actor=actors.indexOf(started.participants.find(p=>p.seat===seat).userId);
 const failingPool={connect:async()=>{const client=await pool.connect();return {query:(sql,args)=>sql.startsWith("insert into game_match_events")?Promise.reject(Error("event failure")):client.query(sql,args),release:()=>client.release()};}};
 await assert.rejects(commandMatch(failingPool,actors[actor],sessions[actor],room.code,{commandId:randomUUID(),expectedVersion:started.version,action:botAction(state)}),/event failure/);
 assert.deepEqual(wire(await getMatch(pool,actors[actor],room.code)),wire(started));
 await pool.query("delete from sessions where token_hash=$1",[sessions[actor]]);
 await assert.rejects(commandMatch(pool,actors[actor],sessions[actor],room.code,{commandId:randomUUID(),expectedVersion:started.version},true),{code:"UNAUTHENTICATED"});
 const peer=actor===0?1:0,command={commandId:randomUUID(),expectedVersion:started.version};
 const ended=await commandMatch(pool,actors[peer],sessions[peer],room.code,command,true);
 assert.equal(ended.match.status,"playing");assert.deepEqual(wire(await commandMatch(pool,actors[peer],sessions[peer],room.code,command,true)),wire(ended));
 assert.equal(ended.match.state.players[ended.match.participants.find(p=>p.userId===actors[peer]).seat].kind,"normal");
 assert.equal((await listMatches(pool,actors[peer])).items.some(m=>m.id===room.id),true);
 assert.equal((await getRoomSync(pool,actors[peer],room.code,started.version)).room.status,"playing");
});

test("PostgreSQL: expulsão no lobby e no jogo, bot sem controle pela conta e saída do último humano",async t=>{
 const {pool,actors,sessions,create,lobby}=await environment(t),room=await create();
 await lobby(room.code,1,"join");const joined=await lobby(room.code,2,"join");
 const input={commandId:randomUUID(),expectedVersion:joined.version,targetUserId:actors[1]};
 await assert.rejects(kickMatch(pool,actors[2],sessions[2],room.code,input),{code:"HOST_ONLY"});
 await assert.rejects(kickMatch(pool,actors[0],sessions[0],room.code,{...input,targetUserId:actors[0]}),{code:"INVALID_TARGET"});
 const kicked=await kickMatch(pool,actors[0],sessions[0],room.code,input);
 assert.equal(kicked.participants.length,2);assert.equal(kicked.capacity,6);
 assert.deepEqual(await kickMatch(pool,actors[0],sessions[0],room.code,input),kicked);
 const rejoined=await lobby(room.code,1,"join");
 const started=await lobby(room.code,0,"start",{expectedVersion:rejoined.version});
 const target=started.participants.find(p=>p.userId===actors[1]);
 const kick={commandId:randomUUID(),expectedVersion:started.version,targetUserId:actors[1]};
 const converted=await kickMatch(pool,actors[0],sessions[0],room.code,kick);
 assert.equal(converted.status,"playing");assert.equal(converted.state.players[target.seat].kind,"normal");
 assert.deepEqual(wire(await kickMatch(pool,actors[0],sessions[0],room.code,kick)),wire(converted));
 const frames=(await getRoomSync(pool,actors[0],room.code,started.version)).frames;
 assert.deepEqual(frames[0].action,{type:"replace",seat:target.seat});
 assert.deepEqual(frames[0].state.players[target.seat].cards,started.state.players[target.seat].cards);
 assert.equal(frames[0].state.players[target.seat].total,started.state.players[target.seat].total);
 await assert.rejects(commandMatch(pool,actors[1],sessions[1],room.code,{commandId:randomUUID(),expectedVersion:converted.version,action:{type:"draw"}}),{code:"PARTICIPATION_ENDED"});
 assert.equal((await getMatch(pool,actors[1],room.code)).status,"playing");
 const gone=await commandMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:converted.version},true);
 assert.equal(gone.match.hostId,actors[2]);assert.equal(gone.match.status,"playing");
 const last=await commandMatch(pool,actors[2],sessions[2],room.code,{commandId:randomUUID(),expectedVersion:gone.match.version},true);
 assert.equal(last.match.status,"abandoned");assert.ok(last.match.state.players.every(p=>p.kind==="normal"));
 await assert.rejects(getMatch(pool,actors[2],room.code),{code:"NOT_FOUND"});
});

test("Socket.IO: duas APIs propagam commits, recuperam reconexão, deduplicam comandos e revogam sessão",async t=>{
 const {pool,actors,sessions,tokens,cleanup}=await environment(t);
 const config={APP_ENV:"test",WEB_ORIGIN:"http://localhost:3000",DEV_WEB_ORIGINS:"http://192.168.1.2:3000",CSRF_SECRET:"test-secret-multiplayer-32-characters"};
 const apps=[createApp(async()=>{}),createApp(async()=>{})],origins=[],sockets=[];
 cleanup.push(async()=>{for(const socket of sockets)socket.disconnect();await Promise.all(apps.map(app=>app.close()));});
 for(const app of apps){await app.register(authRoutes,{pool,config});origins.push(await app.listen({host:"127.0.0.1",port:0}));}
 const wait=async(check)=>{const end=Date.now()+5000;while(Date.now()<end){const value=check();if(value)return value;await delay(10);}throw Error("Socket.IO event timeout");};
 const connect=async(index,server=0,overrides={})=>{
  const nonce=newToken();
  const socket=io(origins[server],{path:"/api/v1/realtime",addTrailingSlash:false,transports:["websocket"],reconnection:false,autoConnect:false,
   extraHeaders:{origin:server===1?config.DEV_WEB_ORIGINS:config.WEB_ORIGIN,cookie:`croebet-session=${tokens[index]}; croebet-csrf=${nonce}`},
   auth:{csrf:csrfToken(config.CSRF_SECRET,nonce,tokens[index])},...overrides});
  sockets.push(socket);socket.rooms=[];socket.closed=[];socket.directories=[];socket.personal=[];socket.lobbyClosed=[];
  socket.on("personal-matches",value=>socket.personal.push(value));
  socket.on("lobby-closed",value=>socket.lobbyClosed.push(value));
  socket.on("lobbies",value=>socket.directories.push(value));socket.on("room",value=>socket.rooms.push(value));socket.on("closed",value=>socket.closed.push(value));
  socket.matches=[];socket.on("matches",value=>socket.matches.push(value));
  socket.spectators=[];socket.on("match-spectators",value=>socket.spectators.push(value));
  await new Promise((resolve,reject)=>{socket.once("connect",resolve);socket.once("connect_error",error=>reject(new Error(`connect actor=${index} server=${server} overrides=${Object.keys(overrides)}: ${error.message}`,{cause:error})));socket.connect();});
  assert.equal(socket.io.engine.transport.name,"websocket");return socket;
 };
 const request=async(socket,value)=>{const reply=await socket.timeout(5000).emitWithAck("request",value);assert.equal(reply.ok,true,JSON.stringify(reply));return reply.data;};
 const watch=async(socket,code,afterVersion=0)=>{const reply=await socket.timeout(5000).emitWithAck("watch",{code,afterVersion});assert.equal(reply.ok,true,JSON.stringify(reply));};
 await assert.rejects(connect(0,0,{auth:{csrf:"invalid"}}));
 await assert.rejects(connect(0,0,{extraHeaders:{origin:"https://another-origin.invalid"}}));
 const host=await connect(0),peer=await connect(1,1),outsider=await connect(2,1);
 const toClose=await request(host,{type:"create",input:{requestId:randomUUID(),game:"flip7",capacity:2,options:{mode:"classic",brutal:false}}});
 const beforeClose=await request(peer,{type:"join",code:toClose.code,input:{commandId:randomUUID()}});
 await watch(outsider);
 await request(host,{type:"close",code:toClose.code,input:{commandId:randomUUID(),expectedVersion:beforeClose.version}});
 await wait(()=>peer.lobbyClosed.some(notice=>notice.code===toClose.code && notice.reason==="host-closed"));
 await wait(()=>outsider.directories.at(-1) && !outsider.directories.at(-1).items.some(item=>item.code===toClose.code));
 assert.deepEqual(outsider.lobbyClosed,[]);
 // Count reads across both API instances, including newly opened pool clients.
 const reads=[];const instrumented=new WeakSet();
 const instrument=client=>{
  if(instrumented.has(client))return;instrumented.add(client);
  const query=client.query;
  client.query=function(...args){
   const sql=(typeof args[0]==="string"?args[0]:args[0]?.text ?? "").trimStart();
   if(sql.startsWith("select"))reads.push({sql,values:args[1]});
   return query.apply(this,args);
  };
 };
 pool.on("acquire",instrument);
 const room=await request(host,{type:"create",input:{requestId:randomUUID(),game:"flip7",capacity:6,options:{mode:"vengeance",brutal:true}}});
 await watch(host,room.code);
 // Navigation remounts the directory on the same global connection. With no
 // intervening changes, every subscription must still receive both snapshots.
 for(let visit=0;visit<2;visit++){
  const off=await host.timeout(5000).emitWithAck("watch",{active:false,afterVersion:0});
  assert.equal(off.ok,true);
  host.directories.length=0;host.matches.length=0;
  await watch(host,room.code);
  assert.equal(host.directories.length,1);
  assert.ok(host.directories[0].items.some(item=>item.code===room.code));
  assert.equal(host.matches.length,1);
 }
 const joined=await request(peer,{type:"join",code:room.code,input:{commandId:randomUUID()}});
 await watch(peer,room.code);
 const waiting=await request(peer,{type:"create",input:{requestId:randomUUID(),game:"flip7",capacity:6,options:{mode:"classic",brutal:false}}});
 await watch(peer,waiting.code);
 assert.equal((await pool.query("select count(*)::int total from match_presence where user_id=$1 and match_id=any($2::uuid[])",[actors[1],[room.id,waiting.id]])).rows[0].total,2);
 await wait(()=>host.rooms.find(value=>value.room.version===joined.version && value.room.onlineUserIds.includes(actors[1])));
 const offPage=await peer.timeout(5000).emitWithAck("watch",{active:false,afterVersion:0});
 assert.equal(offPage.ok,true);
 const started=await request(host,{type:"start",code:room.code,input:{commandId:randomUUID(),expectedVersion:joined.version}});
 const offPageSummary=await wait(()=>peer.personal.at(-1)?.items.find(item=>item.code===room.code && item.status==='playing'));
 assert.equal(typeof offPageSummary.yourTurn,'boolean');
 assert.equal('state' in offPageSummary,false);
 assert.equal((await getMatch(pool,actors[1],waiting.code)).status,"lobby");
 await watch(peer,room.code,joined.version);
 for(const socket of [host,peer]){
  const sync=await wait(()=>socket.rooms.find(value=>value.room.version===started.version));
  assert.equal(sync.room.status,"playing");assert.ok(sync.frames.some(frame=>frame.action.type==="start"));
  assert.equal(JSON.stringify(sync).includes('"deck":'),false);assert.equal(JSON.stringify(sync).includes('"seed":'),false);
 }
 const visitor=await connect(0,0,{extraHeaders:{origin:config.WEB_ORIGIN},auth:{}});
 await watch(visitor,room.code);
 assert.equal((await wait(()=>visitor.rooms[0])).room.status,"playing");
 assert.equal((await pool.query("select count(*)::int count from match_presence where match_id=$1",[room.id])).rows[0].count,2);
 const blocked=await visitor.timeout(5000).emitWithAck("request",{type:"join",code:room.code,input:{commandId:randomUUID()}});
 assert.equal(blocked.ok,false);assert.equal(blocked.error.code,"UNAUTHENTICATED");
 const observer=await connect(2);
 const duplicateObserver=await connect(2);
 const expectedName=(await pool.query("select display_name from users where id=$1",[actors[2]])).rows[0].display_name;
 await watch(observer,room.code);
 await watch(duplicateObserver,room.code);
 assert.deepEqual(await wait(()=>host.spectators.find(event=>event.code===room.code && event.names.length)),{code:room.code,names:[expectedName]});
 assert.deepEqual(await wait(()=>duplicateObserver.spectators.find(event=>event.code===room.code && event.names.length)),{code:room.code,names:[expectedName]});
 observer.disconnect();
 const beforeUnwatch=host.spectators.length;
 assert.equal((await duplicateObserver.timeout(5000).emitWithAck("watch",{active:false,afterVersion:0})).ok,true);
 assert.deepEqual(await wait(()=>host.spectators.slice(beforeUnwatch).find(event=>event.code===room.code)),{code:room.code,names:[]});
 duplicateObserver.disconnect();
 const viewed=await outsider.timeout(5000).emitWithAck("watch",{code:room.code,afterVersion:0});assert.equal(viewed.ok,true);
 const denied=await outsider.timeout(5000).emitWithAck("request",{type:"command",code:room.code,input:{commandId:randomUUID(),expectedVersion:started.version,action:{type:"draw"}}});assert.equal(denied.ok,false);
 // An unchanged room notification still needs a read for its watchers,
 // but must not query another table, the directory or invitation inboxes.
 const unrelated=await createMatch(pool,actors[3],sessions[3],{requestId:randomUUID(),game:"flip7",capacity:2,options:{mode:"classic",brutal:false}});
 await watch(outsider,unrelated.code);
 await delay(150);reads.length=0;
 await pool.query("select pg_notify('croebet_matches',$1)",[JSON.stringify({kind:"room",code:room.code,directory:false,matches:false})]);
 await wait(()=>reads.some(r=>r.sql==="select * from game_matches where code=$1" && r.values?.[0]===room.code));
 await delay(100);
 assert.equal(reads.some(r=>r.sql==="select * from game_matches where code=$1" && r.values?.[0]===unrelated.code),false);
 assert.equal(reads.some(r=>r.sql.includes("m.status='lobby' and g.enabled=true")),false);
 assert.equal(reads.some(r=>r.sql.includes("from game_match_invitations i")),false);
 assert.equal(reads.some(r=>r.sql.includes("array(select p.controller_id")),false);
 const offTable=await peer.timeout(5000).emitWithAck("watch",{active:false,afterVersion:0});
 assert.equal(offTable.ok,true);
 assert.equal((await pool.query("select count(*)::int total from match_presence where user_id=$1 and match_id=$2",[actors[1],room.id])).rows[0].total,1);
 const personal=await wait(()=>peer.personal.at(-1)?.items.find(item=>item.code===room.code));
 assert.equal(personal.status,'playing');assert.equal('state' in personal,false);
 await watch(peer,room.code,started.version);
 const state=(await pool.query("select state from game_matches where id=$1",[room.id])).rows[0].state;
 const seat=state.bonusChoice ?? state.pending?.source ?? state.turn;
 const actor=actors.indexOf(started.participants.find(p=>p.seat===seat).userId),sender=[host,peer][actor],receiver=[peer,host][actor];
 receiver.disconnect();
 const input={commandId:randomUUID(),expectedVersion:started.version,action:botAction(state)};
 const result=await request(sender,{type:"command",code:room.code,input});
 assert.deepEqual(await request(sender,{type:"command",code:room.code,input}),result);
 const rejected=await sender.timeout(5000).emitWithAck("request",{type:"command",code:room.code,input:{...input,commandId:randomUUID()}});
 assert.equal(rejected.ok,false);assert.equal(rejected.error.code,"VERSION_CONFLICT");
 const resumed=await connect(actor===0?1:0,1);
 await watch(resumed,room.code,started.version);
 const recovered=await wait(()=>resumed.rooms.find(value=>value.room.version===result.match.version));
 assert.equal(recovered.reset,false);assert.deepEqual(recovered.frames,result.frames);
 await pool.query("delete from sessions where token_hash=$1",[sessions[actor]]);
 assert.equal((await wait(()=>sender.closed[0])).code,"UNAUTHENTICATED");
 await wait(()=>!sender.connected);
});

test("PostgreSQL: presença global conta contas únicas e ignora lease vencido",async t=>{
 const {refreshPresence,readOnlineCount}=await import("../../dist/modules/matches/service.js");
 const {pool,actors,sessions}=await environment(t),initial=await readOnlineCount(pool);
 assert.equal((await refreshPresence(pool,actors[0],sessions[0])).onlineCount,initial+1);
 assert.equal((await refreshPresence(pool,actors[0],sessions[0])).onlineCount,initial+1);
 assert.equal((await refreshPresence(pool,actors[1],sessions[1])).onlineCount,initial+2);
 await pool.query("update user_presence set expires_at=now()-interval '1 second' where user_id=$1",[actors[0]]);
 assert.equal(await readOnlineCount(pool),initial+1);
 await pool.query("update users set status='suspended' where id=$1",[actors[1]]);
 assert.equal(await readOnlineCount(pool),initial);
});

test("Socket.IO: contagem e diretório online são únicos por conta e chegam a visitantes",async t=>{
 const {pool,tokens,cleanup}=await environment(t);
 const {readOnlineCount}=await import("../../dist/modules/matches/service.js");
 const config={APP_ENV:"test",WEB_ORIGIN:"http://localhost:3000",DEV_WEB_ORIGINS:"http://192.168.1.2:3000",CSRF_SECRET:"test-secret-multiplayer-32-characters"};
 const app=createApp(async()=>{}),sockets=[];
 cleanup.push(async()=>{for(const socket of sockets)socket.disconnect();await app.close();});
 await app.register(authRoutes,{pool,config});
 const origin=await app.listen({host:"127.0.0.1",port:0});
 const wait=async check=>{const end=Date.now()+5000;while(Date.now()<end){const value=check();if(value)return value;await delay(10);}throw Error("Socket.IO event timeout");};
 const connect=async (index,visitorId="11111111-1111-4111-8111-111111111111")=>{
  const nonce=newToken(),authenticated=index!==null;
  const socket=io(origin,{path:"/api/v1/realtime",addTrailingSlash:false,transports:["websocket"],reconnection:false,autoConnect:false,
   extraHeaders:{origin:config.WEB_ORIGIN,cookie:authenticated?`croebet-session=${tokens[index]}; croebet-csrf=${nonce}`:""},
   auth:authenticated?{csrf:csrfToken(config.CSRF_SECRET,nonce,tokens[index])}:{visitorId}});
  const counts=[],directories=[];
  socket.on("online-count",value=>counts.push(value)).on("online-users",value=>directories.push(value));sockets.push(socket);
  await new Promise((resolve,reject)=>{socket.once("connect",resolve);socket.once("connect_error",reject);socket.connect();});
  return {socket,counts,directories};
 };
 const request=async(socket,value)=>{const reply=await socket.timeout(5000).emitWithAck("request",value);assert.equal(reply.ok,true,JSON.stringify(reply));return reply.data;};
 const initial=await readOnlineCount(pool),guest=await connect(null);
 await wait(()=>guest.counts.at(-1)===initial+1);
 guest.socket.emit("watch-online-users");
 await wait(()=>guest.directories.at(-1)?.length===initial);
 const first=await connect(0),second=await connect(0);
 assert.equal((await request(first.socket,{type:"presence"})).onlineCount,initial+1);
 await wait(()=>guest.counts.at(-1)===initial+2);
 await wait(()=>guest.directories.at(-1)?.length===initial+1);
 const events=guest.counts.length;
 assert.equal((await request(second.socket,{type:"presence"})).onlineCount,initial+1);
 await delay(50);assert.equal(guest.counts.length,events);
 const peer=await connect(1);
 assert.equal((await request(peer.socket,{type:"presence"})).onlineCount,initial+2);
 await wait(()=>guest.counts.at(-1)===initial+3);
 await wait(()=>guest.directories.at(-1)?.length===initial+2);
 for (const person of guest.directories.at(-1)) assert.deepEqual(Object.keys(person).sort(), ["avatarUrl","displayName","username"]);
 assert.equal(first.directories.length,0);
 const guestTab=await connect(null);
 await wait(()=>guestTab.counts.at(-1)===initial+3);
 const otherGuest=await connect(null,"22222222-2222-4222-8222-222222222222");
 await wait(()=>guest.counts.at(-1)===initial+4);
 guestTab.socket.disconnect();
 otherGuest.socket.disconnect();
 await wait(()=>guest.counts.at(-1)===initial+3);
 guest.socket.disconnect();
 await wait(()=>first.counts.at(-1)===initial+2);
});

test("PostgreSQL: convites autorizados, presença, repetição e reserva de vaga, recusa e entrada",async t=>{
  const {refreshPresence,listLobbyPlayers,inviteLobbyPlayer}=await import("../../dist/modules/matches/service.js");
  const {pool,actors,sessions,create,lobby}=await environment(t),room=await create(2);
  const inviterName = "Nome do anfitrião";
  await pool.query("update users set display_name=$1 where id=$2", [inviterName, actors[0]]);
  const surname = `Ribeiro_${randomBytes(6).toString("hex")}`;
  const displayName = `Ana ${surname}`;
  const { rows: [{ username }] } = await pool.query("update users set display_name=$1 where id=$2 returning username", [displayName, actors[1]]);
  const byName = await listLobbyPlayers(pool, actors[0], room.code, surname.toUpperCase());
  assert.deepEqual(byName.items.map(person => [person.userId, person.displayName]), [[actors[1], displayName]]);
  const byUsername = await listLobbyPlayers(pool, actors[0], room.code, username.toLowerCase());
  assert.deepEqual(byUsername.items, byName.items);
  let players=await listLobbyPlayers(pool,actors[0],room.code,"");
  assert.equal(players.items.some(p=>p.userId===actors[0]),false);
  assert.equal(players.items.find(p=>p.userId===actors[1]).online,false);
  await refreshPresence(pool,actors[1],sessions[1]);
  players=await listLobbyPlayers(pool,actors[0],room.code,"");
  assert.equal(players.items.find(p=>p.userId===actors[1]).online,true);
  await pool.query("update user_presence set expires_at=now()-interval '1 second' where user_id=$1",[actors[1]]);
  assert.equal((await listLobbyPlayers(pool,actors[0],room.code,"")).items.find(p=>p.userId===actors[1]).online,false);
  await assert.rejects(inviteLobbyPlayer(pool,actors[1],sessions[1],room.code,actors[2]),{code:"HOST_ONLY"});
  await assert.rejects(listLobbyPlayers(pool,actors[1],room.code,""),{code:"HOST_ONLY"});
  await assert.rejects(inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[0]),{code:"ALREADY_JOINED"});
  await assert.rejects(inviteLobbyPlayer(pool,actors[0],"invalid",room.code,actors[1]),{code:"UNAUTHENTICATED"});
  await Promise.all([1,2].map(()=>inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1])));
  assert.equal((await pool.query("select count(*)::int total from game_match_invitations where match_id=$1",[room.id])).rows[0].total,1);
  assert.equal((await getMatch(pool,actors[0],room.code)).participants.length,1);
  const { rows: [reservation] } = await pool.query("select expires_at from game_match_invitations where match_id=$1", [room.id]);
  const [invitation] = (await refreshPresence(pool, actors[1], sessions[1])).items;
  assert.equal(invitation.code, room.code);
  assert.equal(invitation.displayName, inviterName);
  assert.equal(invitation.expiresAt, reservation.expires_at.toISOString());
  assert.equal((await refreshPresence(pool,actors[2],sessions[2])).items.length,0);
  assert.equal((await listLobbyPlayers(pool,actors[0],room.code,"")).items.find(p=>p.userId===actors[1]).invited,true);
  assert.equal((await listLobbyPlayers(pool,actors[0],room.code,"%" )).items.length,0);
  assert.equal((await getMatch(pool,actors[0],room.code)).pendingInvitations[0].userId,actors[1]);
  await assert.rejects(lobby(room.code,2,"join"),{code:"LOBBY_FULL"});
  const {declineInvitation}=await import("../../dist/modules/matches/service.js");
  await declineInvitation(pool,actors[1],sessions[1],room.code);
  assert.equal((await getMatch(pool,actors[0],room.code)).pendingInvitations.length,0);
  await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
  await lobby(room.code,1,"join");
  assert.equal((await refreshPresence(pool,actors[1],sessions[1])).items.length,0);
  await assert.rejects(inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[2]),{code:"LOBBY_FULL"});
  await lobby(room.code,0,"start",{expectedVersion:(await getMatch(pool,actors[0],room.code)).version});
  await assert.rejects(inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[2]),{code:"LOBBY_CLOSED"});
});

test("PostgreSQL: início exige presença na sala de todos, incluindo convidados pendentes",async t=>{
  const {pool,actors,sessions,create,lobby}=await environment(t),room=await create(4);
  const {inviteLobbyPlayer}=await import("../../dist/modules/matches/service.js");
  await lobby(room.code,1,"join");
  await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[2]);
  let current=await getMatch(pool,actors[0],room.code);
  await assert.rejects(lobby(room.code,0,"start",{expectedVersion:current.version}),{code:"INVITATIONS_PENDING"});
  await kickMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:current.version,targetUserId:actors[2]});
  await pool.query("update match_presence set expires_at=now()-interval '1 second' where user_id=$1",[actors[1]]);
  current=await getMatch(pool,actors[0],room.code);
  assert.equal(current.onlineUserIds.includes(actors[1]),false);
  await assert.rejects(lobby(room.code,0,"start",{expectedVersion:current.version}),{code:"PLAYERS_OFFLINE"});
  await pool.query("update match_presence set expires_at=now()+interval '1 minute' where user_id=$1",[actors[1]]);
  assert.equal((await lobby(room.code,0,"start",{expectedVersion:current.version})).status,"playing");
});

test("PostgreSQL: arquivo transacional, replay completo, idempotência e preservação após exclusão",async t=>{
 const {readGameHistory,readMatchReplay,readOwnMatchReplay}=await import("../../dist/modules/admin/match-history.js");
 const {pool,actors,sessions,create,lobby,cleanup}=await environment(t);
 const room=await create();
 cleanup.push(async()=>{await pool.query("delete from game_match_archive_frames where match_id=$1",[room.id]);await pool.query("delete from game_match_archives where id=$1",[room.id]);});
 assert.equal((await pool.query("select 1 from game_match_archives where id=$1",[room.id])).rowCount,0);
 const joined=await lobby(room.code,1,"join");
 let match=await lobby(room.code,0,"start",{expectedVersion:joined.version});
 const rollbackClient=await pool.connect();
 try {
   await rollbackClient.query("begin");
   await rollbackClient.query("update game_matches set status='abandoned' where id=$1",[room.id]);
   assert.equal((await rollbackClient.query("select status from game_match_archives where id=$1",[room.id])).rows[0].status,"abandoned");
   await rollbackClient.query("rollback");
 } finally {rollbackClient.release();}
 assert.equal((await pool.query("select status from game_match_archives where id=$1",[room.id])).rows[0].status,"playing");
 for(let step=0;match.status==="playing"&&step<1500;step++){
   const state=(await pool.query("select state from game_matches where id=$1",[room.id])).rows[0].state;
   const seat=state.bonusChoice ?? state.pending?.source ?? state.turn;
   const actor=actors.indexOf(match.participants.find(p=>p.seat===seat).userId);
   const command={commandId:randomUUID(),expectedVersion:match.version,action:botAction(state)};
   const result=await commandMatch(pool,actors[actor],sessions[actor],room.code,command);
   if(step===0)assert.deepEqual(wire(await commandMatch(pool,actors[actor],sessions[actor],room.code,command)),wire(result));
   match=result.match;
 }
 assert.equal(match.status,"finished");
 const timing=(await pool.query("select floor(greatest(0,extract(epoch from (ended_at-started_at))))::int as seconds from game_match_archives where id=$1",[room.id])).rows[0];
 assert.equal(match.durationSeconds,timing.seconds);
 assert.equal((await getMatch(pool,actors[0],room.code)).durationSeconds,timing.seconds);
 const gameId=(await pool.query("select game_id from game_matches where id=$1",[room.id])).rows[0].game_id;
 const avatarKey=`${actors[0]}.webp`;
 const liveName="Nome depois da partida";
 const {rows:[{username}]}=await pool.query("update users set avatar_key=$1,display_name=$2 where id=$3 returning username",[avatarKey,liveName,actors[0]]);
 const replay=await readMatchReplay(pool,gameId,room.id,0,100);
 const {seat,score,winner,bot}=replay.match.players.find(p=>p.userId===actors[0]);
 assert.deepEqual(replay.match.players[seat],{seat,userId:actors[0],username,name:liveName,avatarUrl:`/api/v1/avatars/${avatarKey}`,score,winner,bot});
 assert.ok(replay.match.players.some(p=>p.winner));
 assert.deepEqual(await readOwnMatchReplay(pool,actors[0],room.code,0,100),replay);
 await assert.rejects(readOwnMatchReplay(pool,actors[2],room.code,0,100),{code:"NOT_FOUND"});
 assert.equal(replay.frames[0].action.type,"start");
 const archive=(await pool.query("select event from game_match_archive_frames where match_id=$1 order by version",[room.id])).rows;
 const events=(await pool.query("select event from game_match_events where match_id=$1 order by version",[room.id])).rows;
 assert.deepEqual(archive,events);assert.equal(replay.match.frameCount,events.length);
 assert.deepEqual(archive.at(-1).event.state,wire(match.state));
 assert.equal(JSON.stringify(archive).includes('"deck"'),false);
 const filtered=await readGameHistory(pool,gameId,{offset:0,limit:20,q:room.code,status:"finished"});
 assert.equal(filtered.items[0].id,room.id);
 assert.equal(filtered.items[0].players.find(p=>p.userId===actors[0]).avatarUrl,`/api/v1/avatars/${avatarKey}`);
 const client=await pool.connect();
 try{await client.query("begin");await client.query("delete from game_matches where id=$1",[room.id]);await client.query("rollback");}finally{client.release();}
 assert.equal((await readMatchReplay(pool,gameId,room.id,0,100)).match.status,"finished");
 await pool.query("delete from game_matches where id=$1",[room.id]);
 assert.equal((await readOwnMatchReplay(pool,actors[1],room.code,0,100)).match.id,room.id);
 await pool.query("delete from sessions where user_id=$1",[actors[0]]);
 await pool.query("delete from users where id=$1",[actors[0]]);
 const afterDeletion=await readMatchReplay(pool,gameId,room.id,0,100);
 const archivedPlayer={seat,userId:actors[0],name:username,avatarUrl:null,score,winner,bot};
 assert.deepEqual(afterDeletion,{...replay,match:{...replay.match,players:replay.match.players.map(p=>p.seat===seat?archivedPlayer:p)}});
});

async function paidEnvironment(t, entry=5) {
 const env=await environment(t),{pool,actors,sessions}=env;
 const {transferCroins}=await import("../../dist/modules/wallet/service.js");
 for(const userId of actors){
   const account=(await pool.query("insert into wallet_accounts(user_id,kind) values($1,'user') returning id",[userId])).rows[0].id;
   await transferCroins(pool,{scope:"match-test-grant",idempotencyKey:randomUUID(),from:"00000000-0000-4000-8000-000000000001",to:account,actorAccountId:account,amount:30,reason:"Test grant",reference:userId});
 }
 env.cleanup.push(async()=>{
   const {refundAccountMatches}=await import("../../dist/modules/matches/economy.js");
   const client=await pool.connect();
   try{await client.query("begin");await client.query("select pg_advisory_xact_lock(47851234)");for(const actor of actors)await refundAccountMatches(client,actor);await client.query("commit");}catch(error){await client.query("rollback");throw error;}finally{client.release();}
 });
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:"flip7",capacity:4,options:{mode:"classic",brutal:false},entryAmount:entry});
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 await env.lobby(room.code,1,"join");
 const balances=async()=> (await pool.query("select user_id,balance from wallet_accounts where user_id=any($1::uuid[]) order by user_id",[actors])).rows;
 const confirm=async(index)=>{
   const current=await getMatch(pool,actors[index],room.code);
   return env.lobby(room.code,index,"confirm-entry",{expectedVersion:current.version,entryAmount:current.entryAmount});
 };
 return {...env,room,balances,confirm};
}

test("PostgreSQL: entrada automática, aumentos invalidam aceite, saldo insuficiente e rollback sem cobrança parcial",async t=>{
 const {pool,actors,sessions,lobby,room,balances,confirm}=await paidEnvironment(t);
 const original=await balances();
 let current=await getMatch(pool,null,room.code);
 assert.deepEqual(room.confirmedUserIds,[actors[0]]);
 assert.deepEqual(current.confirmedUserIds,actors.slice(0,2));
 current=await lobby(room.code,0,"update",{expectedVersion:current.version,capacity:4,options:current.options,entryAmount:31});
 assert.deepEqual(current.confirmedUserIds,[actors[0]]);
 await assert.rejects(lobby(room.code,1,"confirm-entry",{expectedVersion:current.version,entryAmount:5}),{code:"VERSION_CONFLICT"});
 current=await confirm(1);
 await assert.rejects(lobby(room.code,0,"start",{expectedVersion:current.version}),{code:"INSUFFICIENT_FUNDS"});
 assert.deepEqual(await balances(),original);
 assert.equal((await pool.query("select 1 from game_match_stakes where match_id=$1",[room.id])).rowCount,0);
 current=await lobby(room.code,0,"update",{expectedVersion:current.version,capacity:4,options:current.options,entryAmount:5});
 assert.deepEqual(current.confirmedUserIds,actors.slice(0,2));
 const input={commandId:randomUUID(),expectedVersion:current.version};
 const failingPool={connect:async()=>{const client=await pool.connect();return {query:(sql,args)=>sql.startsWith("insert into game_match_events")?Promise.reject(Error("event failure")):client.query(sql,args),release:()=>client.release()};}};
 await assert.rejects(lobbyAction(failingPool,actors[0],sessions[0],room.code,"start",input),/event failure/);
 assert.deepEqual(await balances(),original);
 const [started,retry]=await Promise.all([1,2].map(()=>lobbyAction(pool,actors[0],sessions[0],room.code,"start",input)));
 assert.deepEqual(wire(started),wire(retry));assert.equal(started.potTotal,10);assert.equal(started.settlement,"pending");
 assert.equal((await pool.query("select count(*)::int n from wallet_operations where scope='match-entry' and reference=$1",[room.code])).rows[0].n,2);
 assert.ok((await balances()).filter(a=>actors.slice(0,2).includes(a.user_id)).every(a=>a.balance==='25'));
 // Cleanup is an explicit administrative cancellation: refund before removal.
 const {refundAccountMatches}=await import("../../dist/modules/matches/economy.js");
 const client=await pool.connect();
 try{await client.query("begin");await client.query("select pg_advisory_xact_lock(47851234)");await refundAccountMatches(client,actors[0]);await refundAccountMatches(client,actors[0]);await client.query("commit");}finally{client.release();}
 assert.deepEqual(await balances(),original);
 assert.equal((await getMatch(pool,null,room.code)).settlement,"refunded");
});

test("PostgreSQL: ativar aposta exige confirmação, reduzir aceita e manter preserva pendências",async t=>{
 const {pool,actors,lobby,room,balances}=await paidEnvironment(t,0);
 const original=await balances();
 let current=await getMatch(pool,null,room.code);
 const update=amount=>lobby(room.code,0,"update",{expectedVersion:current.version,capacity:4,options:current.options,entryAmount:amount});
 current=await update(5);
 assert.deepEqual(current.confirmedUserIds,[actors[0]]);
 current=await update(5);
 assert.deepEqual(current.confirmedUserIds,[actors[0]]);
 await assert.rejects(lobby(room.code,0,"start",{expectedVersion:current.version}),{code:"ENTRY_NOT_CONFIRMED"});
 current=await lobby(room.code,2,"join");
 assert.deepEqual(current.confirmedUserIds,[actors[0],actors[2]]);
 // A repeated join does not accept a pending increase for an existing participant.
 current=await lobby(room.code,1,"join");
 assert.deepEqual(current.confirmedUserIds,[actors[0],actors[2]]);
 current=await update(3);
 assert.deepEqual(current.confirmedUserIds,actors.slice(0,3));
 current=await update(0);
 assert.deepEqual(current.confirmedUserIds,[]);
 current=await update(5);
 assert.deepEqual(current.confirmedUserIds,[actors[0]]);
 assert.deepEqual(await balances(),original);
});

test("PostgreSQL: prêmio autoritativo, pote vazio, revanche e arquivo financeiro preservado",async t=>{
 const {pool,actors,sessions,lobby,room,confirm,balances}=await paidEnvironment(t);
 const propose=(index,requestId=randomUUID())=>proposeRematch(pool, actors[index], sessions[index], room.code, requestId);
 await assert.rejects(propose(1), {code:"REMATCH_UNAVAILABLE"});
 let current=await confirm(1);
 let match=await lobby(room.code,0,"start",{expectedVersion:current.version});
 let lastInput,lastActor,lastResult;
 for(let step=0;match.status==='playing' && step<2000;step++){
   const state=(await pool.query("select state from game_matches where id=$1",[room.id])).rows[0].state;
   const seat=state.bonusChoice ?? state.pending?.source ?? state.turn;
   lastActor=actors.indexOf(match.participants.find(p=>p.seat===seat).userId);
   lastInput={commandId:randomUUID(),expectedVersion:match.version,action:botAction(state)};
   lastResult=await commandMatch(pool,actors[lastActor],sessions[lastActor],room.code,lastInput);match=lastResult.match;
 }
 assert.equal(match.status,'finished');assert.equal(match.settlement,'paid');
 assert.equal(match.payouts.reduce((sum,p)=>sum+p.amount,0),10);
 assert.ok(match.payouts.every(p=>match.state.players[p.seat].total===Math.max(...match.state.players.map(p=>p.total)) && !p.house));
 assert.deepEqual(wire(await commandMatch(pool,actors[lastActor],sessions[lastActor],room.code,lastInput)),wire(lastResult));
 assert.equal((await pool.query("select balance from wallet_accounts where id=(select pot_account_id from game_match_stakes where match_id=$1)",[room.id])).rows[0].balance,'0');
 const originalBalances=await balances();
 const spectatorLobby=await propose(2);
 assert.equal(spectatorLobby.capacity,match.capacity);
 assert.deepEqual(spectatorLobby.participants.map(player=>player.userId),[actors[2]]);
 assert.deepEqual(new Set(spectatorLobby.pendingInvitations.map(invitation=>invitation.userId)),new Set(actors.slice(0,2)));
 const publicReplay=await getFinishedMatchReplay(pool,null,room.code,0,2);
 assert.equal(publicReplay.match.id,room.id);
 assert.equal(publicReplay.frames.length,2);
 assert.equal(publicReplay.hasMore,true);
 assert.equal((await getFinishedMatchReplay(pool,actors[2],room.code,2,2)).offset,2);
 const requestId=randomUUID();
 const [rematch,retry]=await Promise.all([propose(1,requestId),propose(1,requestId)]);
 assert.deepEqual(wire(rematch),wire(retry));
 assert.notEqual(rematch.code,room.code);
 assert.equal(rematch.hostId,actors[1]);
 assert.equal(rematch.capacity,match.capacity);
 assert.deepEqual(rematch.options,match.options);
 assert.equal(rematch.entryAmount,5);
 assert.equal(rematch.potTotal,0);
 assert.deepEqual(rematch.confirmedUserIds,[actors[1]]);
 assert.deepEqual(rematch.participants.map(player=>player.userId),[actors[1]]);
 assert.deepEqual(rematch.pendingInvitations.map(invitation=>invitation.userId),[actors[0]]);
 assert.deepEqual((await getMatch(pool,actors[1],rematch.code)).pendingInvitations,rematch.pendingInvitations);
 await assert.rejects(propose(1), {code:"LOBBY_EXISTS"});
 await lobby(rematch.code,0,"join");
 assert.deepEqual((await getMatch(pool,actors[1],rematch.code)).pendingInvitations,[]);
 assert.deepEqual(await balances(),originalBalances);
 const {readGameHistory}=await import("../../dist/modules/admin/match-history.js");
 const gameId=(await pool.query("select game_id from game_matches where id=$1",[room.id])).rows[0].game_id;
 await pool.query("delete from game_matches where id=$1",[room.id]);
 const archived=(await readGameHistory(pool,gameId,{offset:0,limit:20,q:room.code,status:'finished'})).items[0];
 assert.equal(archived.entryAmount,5);assert.deepEqual(archived.payouts,match.payouts);
});

test("PostgreSQL: falha após prêmio reverte ledger e arquivo; retry concorrente rateia sobra uma única vez",async t=>{
 const {pool,actors,sessions,lobby,room,confirm,balances}=await paidEnvironment(t,1);
 await lobby(room.code,2,"join");
 const ready=await confirm(1);
 const started=await lobby(room.code,0,"start",{expectedVersion:ready.version});
 const {createGame}=await import("../../dist/modules/games/flip7/engine.js");
 const {flip7Driver}=await import("../../dist/modules/games/flip7/driver.js");
 // Conserved synthetic end-of-round fixture: seats 0 and 2 tie at 200.
 const state=createGame(started.participants.map(p=>({name:p.username,kind:"human"})),42,{mode:"classic",brutal:false});
 state.players.forEach((p,seat)=>{p.total=seat===1?199:200;p.hasDrawn=true;p.status=seat===0?"playing":"stayed";});
 state.players[0].cards=state.deck.splice(state.deck.findIndex(card=>card.type==="number" && card.value===0),1);
 flip7Driver.parse(state);
 await pool.query("update game_matches set state=$2 where id=$1",[room.id,JSON.stringify(state)]);
 const before=await balances();
 const framesBefore=(await pool.query("select count(*)::int total from game_match_archive_frames where match_id=$1",[room.id])).rows[0].total;
 const input={commandId:randomUUID(),expectedVersion:started.version,action:{type:"stay"}};
 const failingPool={connect:async()=>{const c=await pool.connect();return {query:(sql,args)=>sql.startsWith("insert into game_match_commands")?Promise.reject(Error("receipt failure after payout")):c.query(sql,args),release:()=>c.release()};}};
 await assert.rejects(commandMatch(failingPool,actors[0],sessions[0],room.code,input),/receipt failure after payout/);
 assert.deepEqual(await balances(),before);
 assert.equal((await getMatch(pool,actors[0],room.code)).settlement,"pending");
 assert.equal((await pool.query("select status from game_match_archives where id=$1",[room.id])).rows[0].status,"playing");
 assert.equal((await pool.query("select count(*)::int total from game_match_archive_frames where match_id=$1",[room.id])).rows[0].total,framesBefore);
 assert.equal((await pool.query("select count(*)::int total from wallet_operations where scope='match-prize' and reference=$1",[room.code])).rows[0].total,0);
 const results=await Promise.all([1,2].map(()=>commandMatch(pool,actors[0],sessions[0],room.code,input)));
 assert.deepEqual(wire(results[0]),wire(results[1]));
 assert.equal(results[0].match.status,"finished");
 assert.deepEqual(results[0].match.payouts,[{seat:0,amount:2,house:false},{seat:2,amount:1,house:false}]);
 assert.equal((await pool.query("select count(*)::int total from wallet_operations where scope='match-prize' and reference=$1",[room.code])).rows[0].total,2);
 assert.equal((await pool.query("select balance from wallet_accounts where id=(select pot_account_id from game_match_stakes where match_id=$1)",[room.id])).rows[0].balance,'0');
 assert.equal((await balances()).reduce((sum,row)=>sum+Number(row.balance),0),120);
});

test("PostgreSQL: empates com bot vão à casa; todos abandonam sem reembolso e liquidam pote",async t=>{
 const {pool,actors,sessions,lobby,room,confirm}=await paidEnvironment(t);
 const ready=await confirm(1);
 const started=await lobby(room.code,0,"start",{expectedVersion:ready.version});
 const first=await commandMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:started.version},true);
 const last=await commandMatch(pool,actors[1],sessions[1],room.code,{commandId:randomUUID(),expectedVersion:first.match.version},true);
 assert.equal(last.match.status,'abandoned');assert.equal(last.match.settlement,'paid');
 assert.equal(last.match.payouts.reduce((sum,p)=>sum+p.amount,0),10);assert.ok(last.match.payouts.every(p=>p.house));
 assert.equal((await pool.query("select balance from wallet_accounts where id=(select pot_account_id from game_match_stakes where match_id=$1)",[room.id])).rows[0].balance,'0');
 // Exercise tied seats directly in a rolled-back domain transaction, using real ledger constraints.
 const {settleMatch}=await import("../../dist/modules/matches/economy.js");
 const {fundMatch}=await import("../../dist/modules/matches/economy.js");
 const client=await pool.connect(),id=randomUUID();
 try{
   await client.query("begin");
   await fundMatch(client,id,room.code,5,started.participants);
   const state=structuredClone(started.state);state.phase='over';state.players.forEach((p,i)=>{p.total=200;p.kind=i===0?'normal':'human';});
   const outcome={winners:[0,1],humanSeats:[1]};
   await settleMatch(client,id,room.code,'finished',outcome);await settleMatch(client,id,room.code,'finished',outcome);
   const result=(await client.query("select payouts from game_match_stakes where match_id=$1",[id])).rows[0].payouts;
   assert.deepEqual(result,[{seat:0,amount:5,house:true},{seat:1,amount:5,house:false}]);
 }finally{await client.query("rollback");client.release();}
});


test("PostgreSQL: inícios pagos simultâneos cobram cada pote quando há saldo para ambos",async t=>{
 const {pool,actors,sessions,room,lobby,confirm,balances}=await paidEnvironment(t);
 const other=await createMatch(pool,actors[2],sessions[2],{requestId:randomUUID(),game:"flip7",capacity:4,options:{mode:"classic",brutal:false},entryAmount:5});
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),other.id,actors[2]]);
 await lobby(other.code,0,"join");
 const firstReady=await confirm(1);
 let secondReady=await getMatch(pool,null,other.code);
 secondReady=await lobby(other.code,0,"confirm-entry",{expectedVersion:secondReady.version,entryAmount:5});
 const firstStart={commandId:randomUUID(),expectedVersion:firstReady.version};
 const secondStart={commandId:randomUUID(),expectedVersion:secondReady.version};
 const startFirst=()=>lobbyAction(pool,actors[0],sessions[0],room.code,"start",firstStart);
 const startSecond=()=>lobbyAction(pool,actors[2],sessions[2],other.code,"start",secondStart);
 const started=await Promise.all([startFirst(),startSecond()]);
 assert.deepEqual(started.map(({status,potTotal})=>({status,potTotal})),[
   {status:"playing",potTotal:10},{status:"playing",potTotal:10},
 ]);
 assert.deepEqual(wire(await Promise.all([startFirst(),startSecond()])),wire(started));
 const accounts=await balances();
 assert.deepEqual(actors.slice(0,3).map(id=>accounts.find(a=>a.user_id===id).balance),["20","25","25"]);
 assert.equal((await pool.query("select count(*)::int n from game_match_stakes where match_id=any($1::uuid[])",[[room.id,other.id]])).rows[0].n,2);
});

test("PostgreSQL: novo host fica confirmado e reentrada aceita o valor atual",async t=>{
 const {actors,lobby,room}=await paidEnvironment(t);
 await lobby(room.code,2,"join");
 let current=await lobby(room.code,0,"leave");
 assert.equal(current.hostId,actors[1]);
 assert.deepEqual(new Set(current.confirmedUserIds),new Set([actors[1],actors[2]]));
 current=await lobby(room.code,0,"join");
 assert.deepEqual(new Set(current.confirmedUserIds),new Set(actors.slice(0,3)));
 current=await lobby(room.code,1,"update",{expectedVersion:current.version,capacity:4,options:current.options,entryAmount:10});
 assert.deepEqual(current.confirmedUserIds,[actors[1]]);
 await assert.rejects(lobby(room.code,1,"start",{expectedVersion:current.version}),{code:"ENTRY_NOT_CONFIRMED"});
});

test("PostgreSQL: desenvolvedor hospeda testes e convida usuários sem acesso administrativo ou economia",async t=>{
 const {pool,actors,sessions,tokens,cleanup}=await environment(t);
 const {readOwnMatchReplay}=await import("../../dist/modules/admin/match-history.js");
 const {endTest,inviteLobbyPlayer,stepTest}=await import('../../dist/modules/matches/service.js');
 const input={requestId:randomUUID(),game:'flip7',capacity:3,options:{mode:'classic',brutal:false},development:true,bots:1,onlyBots:false,entryAmount:0};
 await assert.rejects(createMatch(pool,actors[0],sessions[0],input),{code:'GAME_TEST_FORBIDDEN'});
 await pool.query("update users set role='developer' where id=$1",[actors[0]]);
 const config = { APP_ENV: "test", WEB_ORIGIN: "http://localhost:3000", CSRF_SECRET: "test-secret-game-tester-32-characters" };
 const app = createApp(async () => {});
 cleanup.push(() => app.close());
 await app.register(authRoutes, { pool, config });
 const headers = { cookie: `croebet-session=${tokens[0]}` };
 const session = await app.inject({ url: "/api/v1/me", headers });
 assert.equal(session.json().user.role, "developer");
 assert.equal((await app.inject({ url: "/api/v1/admin/users", headers })).statusCode, 404);
 await assert.rejects(createMatch(pool,actors[0],sessions[0],{...input,entryAmount:5}),{code:'TEST_ECONOMY'});
 const room=await createMatch(pool,actors[0],sessions[0],input);
 assert.equal((await listLobbies(pool,null)).items.some(r=>r.id===room.id),false);
 await assert.rejects(getMatch(pool,actors[1],room.code),{code:'NOT_FOUND'});
 await assert.rejects(lobbyAction(pool,actors[1],sessions[1],room.code,'join',{commandId:randomUUID()}),{code:'NOT_FOUND'});
 await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
 const joined=await lobbyAction(pool,actors[1],sessions[1],room.code,'join',{commandId:randomUUID()});
 assert.equal(joined.participants.length,2);
 await assert.rejects(lobbyAction(pool,actors[1],sessions[1],room.code,'start',{commandId:randomUUID(),expectedVersion:joined.version}),{code:'GAME_TEST_FORBIDDEN'});
 for(const actor of actors.slice(0,2))await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actor]);
 const started=await lobbyAction(pool,actors[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:joined.version});
 assert.equal(started.state.players.length,3);assert.equal(started.development,true);
 assert.equal((await listMatches(pool,null)).items.some(r=>r.id===room.id),false);
 assert.equal((await pool.query('select 1 from game_match_archives where id=$1',[room.id])).rowCount,0);
 assert.equal((await pool.query('select 1 from game_match_stakes where match_id=$1',[room.id])).rowCount,0);
 await assert.rejects(pool.query('update game_matches set development=false where id=$1',[room.id]));
 await assert.rejects(pool.query('update game_matches set entry_amount=5 where id=$1',[room.id]));
 await pool.query("update game_matches set status='abandoned' where id=$1",[room.id]);
 for(const game of ['flip7','love-letter']){
 const testRoom=await createMatch(pool,actors[0],sessions[0],{...input,game,requestId:randomUUID(),capacity:2,bots:2,onlyBots:true});
 const response=await lobbyAction(pool,actors[0],sessions[0],testRoom.code,'start',{commandId:randomUUID(),expectedVersion:testRoom.version});
 assert.ok(response);const state=await getMatch(pool,actors[0],testRoom.code);assert.equal(state.status,'playing');assert.ok(state.state.players.every(p=>p.kind==='normal'));
 const command={commandId:randomUUID(),expectedVersion:state.version};await stepTest(pool,actors[0],sessions[0],testRoom.code,command);await stepTest(pool,actors[0],sessions[0],testRoom.code,command);
 assert.equal((await getMatch(pool,actors[0],testRoom.code)).version,state.version+1);
 const cancel={commandId:randomUUID(),expectedVersion:state.version};
 assert.deepEqual(await endTest(pool,actors[0],sessions[0],testRoom.code,cancel),{ok:true});
 assert.deepEqual(await endTest(pool,actors[0],sessions[0],testRoom.code,cancel),{ok:true});
 const {room:ended}=await getRoomSync(pool,actors[0],testRoom.code);
 assert.equal(ended.status,'abandoned');
 assert.equal(ended.version,state.version+2);
 assert.equal((await readOwnMatchReplay(pool, actors[0], testRoom.code, 0, 100)).match.code, testRoom.code);
 }
});


test("PostgreSQL: limite por jogo só no modo público e acesso às mesas de teste por papel",async t=>{
 const {pool,actors,sessions,createFor,lobby}=await environment(t);
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 await pool.query("update users set role='developer' where id=$1",[actors[2]]);
 const testInput={requestId:randomUUID(),game:'flip7',capacity:3,options:{mode:'classic',brutal:false},development:true,bots:1};
 const normal=await createFor(0);
 const firstTest=await createMatch(pool,actors[0],sessions[0],testInput);
 const secondTest=await createMatch(pool,actors[0],sessions[0],{...testInput,requestId:randomUUID()});
 assert.notEqual(firstTest.id,secondTest.id);
 assert.deepEqual(await createMatch(pool,actors[0],sessions[0],testInput),firstTest);
 await assert.rejects(createFor(0),{code:'LOBBY_EXISTS'});
 const ownTest=await createMatch(pool,actors[2],sessions[2],{...testInput,requestId:randomUUID()});
 const otherPublic=await createFor(2);
 const developerDirectory=await listLobbies(pool,actors[2]);
 for(const testRoom of [firstTest,secondTest,ownTest]) {
  assert.ok(developerDirectory.testLobbies.some(r=>r.id===testRoom.id));
 }
 assert.equal(developerDirectory.items.some(r=>r.id===firstTest.id),false);
 for(const viewer of [null,actors[3]]) {
  assert.equal((await listLobbies(pool,viewer)).testLobbies.length,0);
  await assert.rejects(getRoomSync(pool,viewer,firstTest.code),{code:'NOT_FOUND'});
 }
 await lobby(firstTest.code,2,'join');
 const transferred=await lobby(firstTest.code,0,'leave');
 assert.equal(transferred.hostId,actors[2]);
 assert.equal((await getMatch(pool,actors[2],otherPublic.code)).hostId,actors[2]);

 const loveInput=()=>({requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode:'classic',brutal:false},development:true,bots:0,entryAmount:0});
 const [love,parallelLove]=await Promise.all([loveInput(),loveInput()].map(input=>createMatch(pool,actors[0],sessions[0],input)));
 assert.notEqual(love.id,parallelLove.id);
 const {inviteLobbyPlayer}=await import('../../dist/modules/matches/service.js');
 await inviteLobbyPlayer(pool,actors[0],sessions[0],love.code,actors[1]);
 const loveJoined=await lobby(love.code,1,'join');
 await lobby(normal.code,1,'join');
 const joined=await getMatch(pool,actors[0],normal.code);
 await lobby(normal.code,0,'start',{expectedVersion:joined.version});
 assert.equal((await getMatch(pool,actors[0],love.code)).status,'lobby');
 const summaries=await listPersonalMatches(pool,actors[0]);
 assert.deepEqual(new Set(summaries.items.map(r=>r.game)),new Set(['flip7','love-letter']));
 assert.equal(JSON.stringify(summaries).includes('"state"'),false);
 assert.equal(JSON.stringify(summaries).includes('"hand"'),false);
 assert.equal((await listPersonalMatches(pool,actors[3])).items.length,0);
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),love.id,actors[0]]);
 await lobbyAction(pool,actors[0],sessions[0],love.code,'start',{commandId:randomUUID(),expectedVersion:loveJoined.version});
 const another=await createMatch(pool,actors[0],sessions[0],loveInput());
 assert.equal(another.status,'lobby');
 assert.notEqual(another.id,love.id);
 const spectatorDirectory=await listLobbies(pool,actors[2]);
 assert.ok(spectatorDirectory.testMatches.some(r=>r.id===love.id));
 assert.equal((await listLobbies(pool,actors[3])).testMatches.some(r=>r.id===love.id),false);
 const watched=(await getRoomSync(pool,actors[2],love.code)).room;
 assert.equal(watched.status,'playing');
 assert.equal((await listPersonalMatches(pool,actors[2])).items.some(r=>r.code===love.code),false);
 assert.deepEqual(watched.state.legalActions,[]);
 assert.ok(watched.state.players.every(player=>player.hand===null));
 const active=await listPersonalMatches(pool,actors[0]);
 assert.equal(active.items.filter(r=>r.status==='playing').length,2);
 const loveState=(await getRoomSync(pool,actors[0],love.code)).room.state;
 const loveSummary=active.items.find(r=>r.game==='love-letter');
 assert.equal(loveSummary.yourTurn,loveState.turn===0);
 assert.equal(loveSummary.turnKey,loveState.turn===0?`${loveState.round}:0`:null);
 const nextPublic=await createFor(0);
 assert.equal(nextPublic.development,false);
 await assert.rejects(createFor(0),{code:'LOBBY_EXISTS'});
});

test("PostgreSQL: abandono coletivo unânime devolve inclusive a quem já abandonou; rejeição e rollback não pagam",async t=>{
 const {pool,actors,sessions,lobby}=await environment(t);
 const {collectiveCancellation}=await import('../../dist/modules/matches/service.js');
 const {grantInitialBalance}=await import('../../dist/modules/economy/service.js');
 for(const actor of actors){const c=await pool.connect();try{await c.query("begin");await grantInitialBalance(c,actor);await c.query("commit");}catch(e){await c.query("rollback");throw e;}finally{c.release();}}
 const balances=async()=> (await pool.query('select user_id,balance from wallet_accounts where user_id=any($1::uuid[]) order by user_id',[actors])).rows.map(r=>({id:r.user_id,balance:Number(r.balance)}));
 const before=await balances();
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:'flip7',capacity:3,options:{mode:'classic',brutal:false},entryAmount:5});
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 await lobby(room.code,1,'join');let current=await lobby(room.code,2,'join');
 for(const index of [1,2])current=await lobbyAction(pool,actors[index],sessions[index],room.code,'confirm-entry',{commandId:randomUUID(),expectedVersion:current.version,entryAmount:5});
 current=await lobbyAction(pool,actors[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:current.version});
 const stake=(await pool.query('select * from game_match_stakes where match_id=$1',[room.id])).rows[0];assert.equal(Number(stake.pot_total),15);
 const left=await commandMatch(pool,actors[2],sessions[2],room.code,{commandId:randomUUID(),expectedVersion:current.version},true);current=left.match;
 await assert.rejects(collectiveCancellation(pool,actors[2],sessions[2],room.code,{commandId:randomUUID(),expectedVersion:current.version}),{code:'NOT_A_PARTICIPANT'});
 const proposalCommand={commandId:randomUUID(),expectedVersion:current.version};await collectiveCancellation(pool,actors[0],sessions[0],room.code,proposalCommand);await collectiveCancellation(pool,actors[0],sessions[0],room.code,proposalCommand);
 current=await getMatch(pool,actors[0],room.code);assert.equal(current.cancellation.eligibleUserIds.length,2);assert.equal(current.status,'playing');
 await collectiveCancellation(pool,actors[1],sessions[1],room.code,{commandId:randomUUID(),expectedVersion:current.version,proposalId:current.cancellation.id,accept:false});
 assert.equal((await pool.query('select status from game_match_stakes where match_id=$1',[room.id])).rows[0].status,'pending');
 current=await getMatch(pool,actors[0],room.code);assert.equal(current.cancellation,null);
 await collectiveCancellation(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:current.version});
 current=await getMatch(pool,actors[0],room.code);
 const vote={commandId:randomUUID(),expectedVersion:current.version,proposalId:current.cancellation.id,accept:true};
 const failingPool={connect:async()=>{const c=await pool.connect();return {query:(sql,args)=>{if(sql.includes("set status='refunded',payouts"))throw Error('refund rollback');return c.query(sql,args);},release:()=>c.release()};}};
 await assert.rejects(collectiveCancellation(failingPool,actors[1],sessions[1],room.code,vote),/refund rollback/);
 assert.equal((await getMatch(pool,actors[0],room.code)).cancellation.acceptedUserIds.length,1);
 await collectiveCancellation(pool,actors[1],sessions[1],room.code,vote);await collectiveCancellation(pool,actors[1],sessions[1],room.code,vote);
 assert.deepEqual(await balances(),before);
 assert.equal((await pool.query('select balance from wallet_accounts where id=$1',[stake.pot_account_id])).rows[0].balance,'0');
 assert.equal((await pool.query('select status from game_match_stakes where match_id=$1',[room.id])).rows[0].status,'refunded');
 assert.equal((await pool.query('select status from game_matches where id=$1',[room.id])).rows[0].status,'abandoned');
 assert.equal((await pool.query("select count(*)::int total from game_match_cancellations where match_id=$1 and status='accepted'",[room.id])).rows[0].total,1);
 assert.equal((await pool.query('select status from game_match_archives where id=$1',[room.id])).rows[0].status,'abandoned');
});

test("PostgreSQL: administrador cancela partida de outro host com devolução e replay", async t => {
  const { pool, actors, sessions, lobby } = await environment(t);
  const { grantInitialBalance } = await import("../../dist/modules/economy/service.js");
  const { cancelAdminMatch, readMatchReplay } = await import("../../dist/modules/admin/match-history.js");
  const { collectiveCancellation } = await import("../../dist/modules/matches/service.js");
  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const actor of actors.slice(0, 2)) await grantInitialBalance(client, actor);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
  const balances = async () => (await pool.query("select balance from wallet_accounts where user_id=any($1::uuid[]) order by user_id", [actors.slice(0, 2)])).rows;
  const before = await balances();
  await pool.query("update users set role='admin' where id=$1", [actors[2]]);
  const room = await createMatch(pool, actors[0], sessions[0], {
    requestId: randomUUID(), game: "flip7", capacity: 2, options: { mode: "classic", brutal: false }, entryAmount: 5,
  });
  const { rows: [{ game_id: gameId }] } = await pool.query("select game_id from game_matches where id=$1", [room.id]);
  const cancel = (actor, game = gameId) => cancelAdminMatch(pool, actors[actor], sessions[actor], game, room.id);
  await assert.rejects(cancel(2), { code: "NOT_FOUND" });
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), room.id, actors[0]]);
  const joined = await lobby(room.code, 1, "join");
  const confirmed = await lobby(room.code, 1, "confirm-entry", { expectedVersion: joined.version, entryAmount: 5 });
  const started = await lobby(room.code, 0, "start", { expectedVersion: confirmed.version });
  await collectiveCancellation(pool, actors[0], sessions[0], room.code, { commandId: randomUUID(), expectedVersion: started.version });
  const replay = await readMatchReplay(pool, gameId, room.id, 0, 100);
  await assert.rejects(cancel(0), { code: "NOT_FOUND" });
  await assert.rejects(cancel(2, randomUUID()), { code: "NOT_FOUND" });
  assert.deepEqual(await Promise.all([cancel(2), cancel(2)]), [{ ok: true }, { ok: true }]);
  assert.deepEqual(await balances(), before);
  const ended = await readMatchReplay(pool, gameId, room.id, 0, 100);
  assert.equal(ended.match.status, "abandoned");
  assert.equal(ended.match.settlement, "refunded");
  assert.deepEqual(ended.frames, replay.frames);
  assert.equal((await pool.query("select status from game_match_cancellations where match_id=$1", [room.id])).rows[0].status, "closed");
  assert.deepEqual((await pool.query("select actor_id from admin_audit where target_id=$1 and action='match.cancel'", [room.id])).rows, [{ actor_id: actors[2] }]);
});

test("PostgreSQL: se todos abandonam sozinhos, as entradas ficam com a casa",async t=>{
 const {pool,actors,sessions,lobby}=await environment(t);
 const {grantInitialBalance}=await import('../../dist/modules/economy/service.js');
 for(const actor of actors.slice(0,2)){const c=await pool.connect();try{await c.query("begin");await grantInitialBalance(c,actor);await c.query("commit");}catch(e){await c.query("rollback");throw e;}finally{c.release();}}
 const house='00000000-0000-4000-8000-000000000002';const prior=BigInt((await pool.query('select balance from wallet_accounts where id=$1',[house])).rows[0].balance);
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:'flip7',capacity:2,options:{mode:'classic',brutal:false},entryAmount:5});
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 let current=await lobby(room.code,1,'join');current=await lobbyAction(pool,actors[1],sessions[1],room.code,'confirm-entry',{commandId:randomUUID(),expectedVersion:current.version,entryAmount:5});
 current=await lobbyAction(pool,actors[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:current.version});
 current=(await commandMatch(pool,actors[1],sessions[1],room.code,{commandId:randomUUID(),expectedVersion:current.version},true)).match;
 current=(await commandMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:current.version},true)).match;
 assert.equal(current.status,'abandoned');assert.equal(current.settlement,'paid');
 assert.equal(BigInt((await pool.query('select balance from wallet_accounts where id=$1',[house])).rows[0].balance)-prior,10n);
 assert.ok((await pool.query('select balance from wallet_accounts where user_id=any($1::uuid[])',[actors.slice(0,2)])).rows.every(r=>r.balance==='25'));
});

test('PostgreSQL: Love Letter usa comandos comuns, recibos idempotentes e abandono sem expor mãos',async t=>{
 const {pool,actors,sessions}=await environment(t);
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode:'modern',brutal:false},development:true,bots:1,onlyBots:false,entryAmount:0});
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 await lobbyAction(pool,actors[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:room.version});
 const started=await getMatch(pool,actors[0],room.code);
 assert.equal(started.game,'love-letter');assert.ok(started.state.legalActions.length);
 const input={commandId:randomUUID(),expectedVersion:started.version,action:started.state.legalActions[0]};
 const replies=await Promise.all([1,2].map(()=>commandMatch(pool,actors[0],sessions[0],room.code,input)));
 assert.deepEqual(wire(replies[0]),wire(replies[1]));
 for(const projection of [replies[0].before,replies[0].match.state,...replies[0].frames.map(frame=>frame.state)]){
  if(projection.phase==='playing')assert.ok(projection.players.every(player=>player.hand===null));
  assert.deepEqual(projection.privateInfo,[]);assert.deepEqual(projection.legalActions,[]);
 }
 assert.equal((await pool.query('select count(*)::int total from game_match_commands where match_id=$1 and command_id=$2',[room.id,input.commandId])).rows[0].total,1);
 await assert.rejects(commandMatch(pool,actors[0],sessions[0],room.code,{...input,commandId:randomUUID()}),{code:'VERSION_CONFLICT'});
 const current=await getRoomSync(pool,actors[0],room.code,started.version);
 assert.equal(current.reset,false);assert.deepEqual(current.frames,replies[0].frames);
 const events=(await pool.query('select event from game_match_events where match_id=$1 order by version',[room.id])).rows;
 for(const {event} of events){
  if(event.state.phase==='playing')assert.ok(event.state.players.every(player=>player.hand===null));
  assert.deepEqual(event.state.privateInfo,[]);assert.deepEqual(event.state.legalActions,[]);
  assert.equal('cards' in event.action,false);
 }
 await commandMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:current.room.version},true);
 assert.equal((await pool.query('select controller_id from game_match_players where match_id=$1 and seat=0',[room.id])).rows[0].controller_id,null);
 assert.equal((await pool.query('select count(*)::int total from game_match_archives where id=$1',[room.id])).rows[0].total,0);
 assert.equal((await pool.query('select count(*)::int total from game_match_stakes where match_id=$1',[room.id])).rows[0].total,0);
});

test("PostgreSQL: ausência do host não transfere propriedade e libera vagas de outros participantes", async t => {
 const {pool,actors,sessions,create,lobby}=await environment(t);
 const {maintainLobbies}=await import("../../dist/modules/matches/lobby-maintenance.js");
 const room=await create(); await lobby(room.code,1,"join"); await lobby(room.code,2,"join");
 await pool.query("delete from match_presence where match_id=$1 and user_id<>$2",[room.id,actors[1]]);
 await maintainLobbies(pool);
 assert.equal((await getMatch(pool,actors[1],room.code)).participants.length,3);
 await pool.query("update game_match_players set lobby_offline_since=clock_timestamp()-interval '121 seconds' where match_id=$1 and user_id<>$2",[room.id,actors[1]]);
 await Promise.all([maintainLobbies(pool),maintainLobbies(pool)]);
 const next=await getMatch(pool,actors[1],room.code);
 assert.equal(next.hostId,actors[0]); assert.deepEqual(next.participants.map(p=>p.userId),actors.slice(0,2));
 assert.equal((await listPersonalMatches(pool,actors[0])).items.some(m=>m.code===room.code),true);
 assert.equal((await pool.query("select count(*)::int total from game_match_stakes where match_id=$1",[room.id])).rows[0].total,0);
 await assert.rejects(createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:"flip7",capacity:2,options:{mode:"classic",brutal:false}}),{code:"LOBBY_EXISTS"});
});

test("PostgreSQL: todos offline têm cinco minutos e encerramento preserva registro", async t => {
 const {pool,actors,create,lobby}=await environment(t);
 const {maintainLobbies}=await import("../../dist/modules/matches/lobby-maintenance.js");
 const room=await create(); await lobby(room.code,1,"join");
 await pool.query("delete from match_presence where match_id=$1",[room.id]);
 await maintainLobbies(pool);
 await pool.query("update game_match_players set lobby_offline_since=clock_timestamp()-interval '3 minutes' where match_id=$1",[room.id]);
 await pool.query("update game_matches set lobby_offline_since=clock_timestamp()-interval '3 minutes' where id=$1",[room.id]);
 await maintainLobbies(pool);
 assert.equal((await getMatch(pool,actors[0],room.code)).participants.length,2);
 await pool.query("update game_matches set lobby_offline_since=clock_timestamp()-interval '301 seconds' where id=$1",[room.id]);
 await maintainLobbies(pool);
 const row=(await pool.query("select status,lobby_closed_reason from game_matches where id=$1",[room.id])).rows[0];
 assert.deepEqual(row,{status:"abandoned",lobby_closed_reason:"offline"});
 assert.equal((await pool.query("select count(*)::int total from game_match_players where match_id=$1",[room.id])).rows[0].total,2);
 await assert.rejects(getMatch(pool,actors[0],room.code),{code:"NOT_FOUND"});
});

test("PostgreSQL: reconectar com outra aba restaura presença e reinicia tolerância", async t => {
 const {pool,actors,create,lobby}=await environment(t);
 const {maintainLobbies}=await import("../../dist/modules/matches/lobby-maintenance.js");
 const room=await create();await lobby(room.code,1,"join");
 await pool.query("update game_match_players set lobby_offline_since=clock_timestamp()-interval '3 minutes' where match_id=$1",[room.id]);
 await pool.query("update game_matches set lobby_offline_since=clock_timestamp()-interval '10 minutes' where id=$1",[room.id]);
 await maintainLobbies(pool);
 assert.equal((await getMatch(pool,actors[0],room.code)).participants.length,2);
 assert.equal((await pool.query("select lobby_offline_since from game_matches where id=$1",[room.id])).rows[0].lobby_offline_since,null);
 assert.ok((await pool.query("select lobby_offline_since from game_match_players where match_id=$1",[room.id])).rows.every(p=>p.lobby_offline_since===null));
});

test("PostgreSQL: manter aberto exige host, é idempotente e prazo vencido bloqueia início", async t => {
 const {pool,actors,sessions,create,lobby}=await environment(t);
 const {maintainLobbies}=await import("../../dist/modules/matches/lobby-maintenance.js");
 const room=await create();await lobby(room.code,1,"join");
 await pool.query("update game_matches set lobby_expires_at=clock_timestamp()+interval '1 minute' where id=$1",[room.id]);
 const personal=await listPersonalMatches(pool,actors[0]);assert.ok(personal.items.find(m=>m.code===room.code).lobbyExpiresAt);
 assert.equal((await listPersonalMatches(pool,actors[1])).items.find(m=>m.code===room.code).lobbyExpiresAt,null);
 await assert.rejects(lobby(room.code,1,"keep-open"),{code:"HOST_ONLY"});
 const command={commandId:randomUUID()};
 const renewed=await lobbyAction(pool,actors[0],sessions[0],room.code,"keep-open",command);
 assert.ok(Date.parse(renewed.lobbyExpiresAt)>Date.now()+31*60000);
 assert.deepEqual(await lobbyAction(pool,actors[0],sessions[0],room.code,"keep-open",command),JSON.parse(JSON.stringify(renewed)));
 await pool.query("update game_matches set lobby_expires_at=clock_timestamp()-interval '1 second' where id=$1",[room.id]);
 await assert.rejects(lobby(room.code,0,"start",{expectedVersion:renewed.version}),{code:"LOBBY_CLOSED"});
 await assert.rejects(lobby(room.code,0,"keep-open"),{code:"LOBBY_CLOSED"});
 await maintainLobbies(pool);
 assert.equal((await pool.query("select lobby_closed_reason from game_matches where id=$1",[room.id])).rows[0].lobby_closed_reason,"expired");
});

test("PostgreSQL: lobby de desenvolvimento só expira após trinta minutos offline; partida iniciada permanece", async t => {
 const {pool,actors,sessions,create,lobby}=await environment(t);
 const {maintainLobbies}=await import("../../dist/modules/matches/lobby-maintenance.js");
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const dev=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:"flip7",capacity:2,options:{mode:"classic",brutal:false},development:true,bots:2,onlyBots:true});
 await pool.query("update game_matches set lobby_offline_since=clock_timestamp()-interval '29 minutes',lobby_expires_at=clock_timestamp()-interval '1 hour' where id=$1",[dev.id]);
 await maintainLobbies(pool);assert.equal((await getMatch(pool,actors[0],dev.code)).status,"lobby");
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,clock_timestamp()+interval '1 hour')",[randomUUID(),dev.id,actors[0]]);
 await maintainLobbies(pool);
 assert.equal((await pool.query("select lobby_offline_since from game_matches where id=$1",[dev.id])).rows[0].lobby_offline_since,null);
 await pool.query("delete from match_presence where match_id=$1",[dev.id]);
 await pool.query("update game_matches set lobby_offline_since=clock_timestamp()-interval '31 minutes' where id=$1",[dev.id]);
 await maintainLobbies(pool);await assert.rejects(getMatch(pool,actors[0],dev.code),{code:"NOT_FOUND"});
 const room=await create();const joined=await lobby(room.code,1,"join");await lobby(room.code,0,"start",{expectedVersion:joined.version});
 await pool.query("update game_matches set lobby_expires_at=clock_timestamp()-interval '1 hour',lobby_offline_since=clock_timestamp()-interval '1 hour' where id=$1",[room.id]);
 await pool.query("delete from match_presence where match_id=$1",[room.id]);
 await maintainLobbies(pool);assert.equal((await getMatch(pool,actors[0],room.code)).status,"playing");
});

for (const [game, count] of [['flip7',2],['love-letter',2],['love-letter',4]]) test(`PostgreSQL: ${game} arquiva testes com ${count} bots, mede reprodução e preserva replay`,async t=>{
 const {pool,actors,sessions}=await environment(t);
 const {stepTest,trackTestPlayback}=await import('../../dist/modules/matches/service.js');
 const {readOwnMatchReplay,readMatchReplay,readGameHistory}=await import('../../dist/modules/admin/match-history.js');
 const {matchHistoryQuerySchema}=await import('@croebet/shared');
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const lobby=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game,capacity:count,options:{mode:'classic',brutal:false},development:true,bots:count,onlyBots:true});
 let room=await lobbyAction(pool,actors[0],sessions[0],lobby.code,'start',{commandId:randomUUID(),expectedVersion:lobby.version});
 await assert.rejects(trackTestPlayback(pool,actors[1],sessions[1],room.code,true),{code:'GAME_TEST_FORBIDDEN'});
 await assert.rejects(readOwnMatchReplay(pool,actors[1],room.code,0,100),{code:'NOT_FOUND'});
 await assert.rejects(getFinishedMatchReplay(pool,actors[0],room.code,0,100),{code:'NOT_FOUND'});
 await trackTestPlayback(pool,actors[0],sessions[0],room.code,true);
 // Expired lease: 10 seconds of playback, then 50 seconds away from the tab.
 await pool.query("update game_matches set playback_since=statement_timestamp()-interval '60 seconds',playback_until=statement_timestamp()-interval '50 seconds',started_at=statement_timestamp()-interval '120 seconds' where id=$1",[room.id]);
 await pool.query('update game_test_archives a set started_at=m.started_at from game_matches m where a.id=m.id and m.id=$1',[room.id]);
 await trackTestPlayback(pool,actors[0],sessions[0],room.code,false);
 const paused=Number((await pool.query('select playback_milliseconds from game_matches where id=$1',[room.id])).rows[0].playback_milliseconds);
 assert.ok(paused>=9999 && paused<=10001);
 await trackTestPlayback(pool,actors[0],sessions[0],room.code,false);
 assert.equal(Number((await pool.query('select playback_milliseconds from game_matches where id=$1',[room.id])).rows[0].playback_milliseconds),paused);
 let duplicate;
 for(let steps=0;room.status==='playing' && steps<3000;steps++){
  const input={commandId:randomUUID(),expectedVersion:room.version};
  await stepTest(pool,actors[0],sessions[0],room.code,input);
  if(!duplicate){await stepTest(pool,actors[0],sessions[0],room.code,input);duplicate=input;}
  room=await getMatch(pool,actors[0],room.code);
 }
 assert.equal(room.status,'finished');assert.ok(room.durationSeconds>=120);assert.equal(room.activeDurationSeconds,10);
 const first=await readOwnMatchReplay(pool,actors[0],room.code,0,100);
 assert.deepEqual(await getFinishedMatchReplay(pool,actors[0],room.code,0,100),first);
 await assert.rejects(getFinishedMatchReplay(pool,actors[1],room.code,0,100),{code:'NOT_FOUND'});
 await assert.rejects(getFinishedMatchReplay(pool,null,room.code,0,100),{code:'NOT_FOUND'});
 const propose=()=>proposeRematch(pool,actors[0],sessions[0],room.code,randomUUID());
 if (count === 4) await assert.rejects(propose(),{code:'PLAYER_ONLY'});
 else {
  const next=await propose();
  assert.equal(next.game,game);
  assert.equal(next.capacity,count+1);
  assert.equal(next.bots,count);
  assert.equal(next.onlyBots,false);
  assert.equal(next.participants[0].userId,actors[0]);
  await pool.query('delete from game_matches where id=$1',[next.id]);
 }
 const gameId=(await pool.query('select game_id from game_matches where id=$1',[room.id])).rows[0].game_id;
 assert.equal(first.match.development,true);assert.equal(first.match.activeDurationSeconds,10);
 assert.ok(first.match.frameCount>1);assert.equal(first.frames[0].action.type,'start');
 assert.equal(first.match.durationSeconds,room.durationSeconds);
 const all=[];
 for(let offset=0;offset<first.match.frameCount;offset+=100){const page=await readOwnMatchReplay(pool,actors[0],room.code,offset,100);all.push(...page.frames);}
 assert.equal(all.length,first.match.frameCount);assert.deepEqual(all.at(-1).state,first.finalState);
 if(game==='love-letter')for(const frame of all){assert.deepEqual(frame.state.privateInfo,[]);assert.deepEqual(frame.state.legalActions,[]);if(frame.state.phase==='playing')assert.ok(frame.state.players.every(p=>p.hand===null));}
 assert.equal((await pool.query('select 1 from game_match_archives where id=$1',[room.id])).rowCount,0);
 assert.equal((await pool.query('select 1 from game_match_stakes where match_id=$1',[room.id])).rowCount,0);
 const history=await readGameHistory(pool,gameId,matchHistoryQuerySchema.parse({source:'development',q:room.code}));
 assert.equal(history.items[0].id,room.id);assert.ok(history.averages.some(group=>group.onlyBots && group.players===count && group.count>=1));
 const official=await readGameHistory(pool,gameId,matchHistoryQuerySchema.parse({q:room.code}));assert.equal(official.items.length,0);
 await pool.query('delete from game_matches where id=$1',[room.id]);
 await pool.query('delete from sessions where user_id=$1',[actors[0]]);
 await pool.query('delete from users where id=$1',[actors[0]]);
 assert.equal((await readMatchReplay(pool,gameId,room.id,0,100)).match.frameCount,first.match.frameCount);
});

test("PostgreSQL/Socket.IO: Coup confirma reações concorrentes e retoma um desafio com a mão privada", { timeout: 20_000 }, async t => {
  const { pool, actors, sessions, tokens, lobby, cleanup } = await environment(t);
  const { inviteLobbyPlayer } = await import("../../dist/modules/matches/service.js");
  await pool.query("update users set role='admin' where id=$1", [actors[0]]);
  const room = await createMatch(pool, actors[0], sessions[0], {
    requestId: randomUUID(), game: "coup", capacity: 4, options: { mode: "social", brutal: false },
    development: true, bots: 0, onlyBots: false, entryAmount: 0,
  });
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), room.id, actors[0]]);
  let ready = room;
  for (const index of [1, 2, 3]) {
    await inviteLobbyPlayer(pool, actors[0], sessions[0], room.code, actors[index]);
    ready = await lobby(room.code, index, "join");
  }
  const settings = { expectedVersion: ready.version, capacity: ready.capacity, options: { ...ready.options, reactionSeconds: "20", variantCards: true } };
  ready = await lobby(room.code, 0, "update", settings);
  assert.deepEqual((await getMatch(pool, actors[1], room.code)).options, settings.options);
  const started = await lobby(room.code, 0, "start", { expectedVersion: ready.version });
  assert.deepEqual(started.options, settings.options);
  await assert.rejects(lobby(room.code, 0, "update", { ...settings, expectedVersion: started.version }), { code: "LOBBY_CLOSED" });
  const seat = index => started.participants.find(person => person.userId === actors[index]).seat;
  const actor = actors.findIndex((_, index) => seat(index) === started.state.turn);
  const [target, first, second] = [0, 1, 2, 3].filter(index => index !== actor);
  const targetHand = ["Condessa", { role: "Embaixador", variant: 2 }];
  await pool.query("update game_matches set state=jsonb_set(state, array['hands',$2], $3::jsonb) where id=$1", [room.id, String(seat(target)), JSON.stringify(targetHand)]);
  const command = (index, expectedVersion, key, commandId = randomUUID()) => commandMatch(pool, actors[index], sessions[index], room.code, {
    commandId, expectedVersion,
    action: { type: "social-choice", game: "coup", seat: seat(index), key },
  });
  const view = index => getMatch(pool, actors[index], room.code);
  const choice = (match, key) => match.state.choices.find(option => option.key.split("@", 1)[0] === key).key;

  const openedAt = Date.now();
  await command(actor, started.version, `steal:${seat(target)}`);
  const snapshots = await Promise.all([first, second].map(view));
  assert.equal(snapshots[0].version, snapshots[1].version);
  const deadline = snapshots[0].state.deadline;
  assert.ok(deadline >= openedAt + 20_000);
  await Promise.all([first, second].map((index, position) =>
    command(index, snapshots[position].version, choice(snapshots[position], "pass"))
  ));
  const targetView = (await getRoomSync(pool, actors[target], room.code, 0)).room;
  assert.equal(targetView.state.deadline, deadline);
  assert.equal(targetView.version, snapshots[0].version + 2);
  await command(target, targetView.version, choice(targetView, "block:Embaixador"));

  const blocking = await view(first);
  assert.equal(blocking.state.phase, "challenge-block");

  const config = { APP_ENV: "test", WEB_ORIGIN: "http://localhost:3000", CSRF_SECRET: "test-secret-multiplayer-32-characters" };
  const app = createApp(async () => {});
  cleanup.push(() => app.close());
  await app.register(authRoutes, { pool, config });
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const nonce = newToken();
  const socket = io(origin, { path: "/api/v1/realtime", addTrailingSlash: false, transports: ["websocket"],
    reconnection: false, autoConnect: false,
    extraHeaders: { origin: config.WEB_ORIGIN, cookie: `croebet-session=${tokens[target]}; croebet-csrf=${nonce}` },
    auth: { csrf: csrfToken(config.CSRF_SECRET, nonce, tokens[target]) },
  });
  cleanup.push(() => socket.disconnect());
  const connect = () => new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
    socket.connect();
  });
  const watch = async afterVersion => {
    const snapshot = new Promise(resolve => socket.once("room", resolve));
    const result = await socket.timeout(5000).emitWithAck("watch", { code: room.code, afterVersion });
    assert.equal(result.ok, true, JSON.stringify(result));
    return snapshot;
  };
  await connect();
  const observed = await watch(blocking.version);
  assert.equal(observed.room.version, blocking.version);
  assert.deepEqual(observed.room.state.coup.ownHand, targetHand);
  assert.deepEqual(observed.room.state.choices, []);
  socket.disconnect();

  const challenge = choice(blocking, "challenge");
  const results = await Promise.allSettled([first, second].map(index => command(index, blocking.version, challenge)));
  assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
  assert.equal(results.find(result => result.status === "rejected").reason.code, "VERSION_CONFLICT");
  const challenged = await view(target);
  assert.equal(challenged.version, blocking.version + 1);
  assert.equal(challenged.state.phase, "answer-challenge");
  assert.equal(challenged.state.deadline, null);
  assert.equal(challenged.state.coup.lastPlay.reactions.filter(reaction => reaction.kind === "challenge-block").length, 1);
  await connect();
  const resumed = await watch(blocking.version);
  assert.equal(resumed.reset, true);
  assert.deepEqual(resumed.frames, []);
  assert.deepEqual(resumed.room.state, challenged.state);
  assert.equal(choice(resumed.room, "prove:1"), "prove:1");
  await assert.rejects(command(first, challenged.version, "prove:1"), { code: "NOT_YOUR_TURN" });
  await assert.rejects(command(target, blocking.version, "prove:1"), { code: "VERSION_CONFLICT" });

  const proofId = randomUUID();
  const receipts = await Promise.all([0, 1].map(() => command(target, challenged.version, "prove:1", proofId)));
  assert.deepEqual(receipts, [{ ok: true }, { ok: true }]);
  await assert.rejects(command(target, challenged.version, "card:0", proofId), { code: "IDEMPOTENCY_CONFLICT" });
  const [owner, opponent] = await Promise.all([view(target), view(first)]);
  assert.equal(owner.version, challenged.version + 1);
  assert.equal(owner.state.coup.proofSlot, 1);
  assert.equal(opponent.state.coup.proofSlot, undefined);
  const proof = [{ kind: "proof", seat: seat(target), role: "Embaixador", variant: 2 }];
  assert.deepEqual(opponent.state.coup.cardEvents, proof);
  const { rows: [{ event }] } = await pool.query("select event from game_match_events where match_id=$1 and version=$2", [room.id, owner.version]);
  assert.deepEqual(event.action, { type: "step" });
  assert.deepEqual(event.state.coup.ownHand, []);
  assert.deepEqual(event.state.coup.cardEvents, proof);
  assert.deepEqual(event.state.choices, []);
  assert.equal(event.state.coup.proofSlot, undefined);
});

test('PostgreSQL: inspeção do Padre persiste, reconecta, protege valores e confirma uma única vez',async t=>{
 const {pool,actors,sessions}=await environment(t);
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode:'modern',brutal:false},development:true,bots:0,onlyBots:false,entryAmount:0});
 const {inviteLobbyPlayer}=await import('../../dist/modules/matches/service.js');
 await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
 await lobbyAction(pool,actors[1],sessions[1],room.code,'join',{commandId:randomUUID()});
 for(const actor of actors.slice(0,2))await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actor]);
 const ready=await getMatch(pool,actors[0],room.code);
 await lobbyAction(pool,actors[0],sessions[0],room.code,'start',{commandId:randomUUID(),expectedVersion:ready.version});
 const {createLove}=await import('../../dist/modules/games/love-letter/engine.js');
 const state=createLove([{name:'A',kind:'human'},{name:'B',kind:'human'}],'modern');
 state.turn=0;state.players[0].hand=[2,9];state.players[1].hand=[4];state.deck=[4,4,4];
 await pool.query('update game_matches set state=$2 where id=$1',[room.id,JSON.stringify(state)]);
 const initial=await getMatch(pool,actors[0],room.code);
 const played=await commandMatch(pool,actors[0],sessions[0],room.code,{commandId:randomUUID(),expectedVersion:initial.version,action:{type:'play',card:2,target:1}});
 const owner=await getRoomSync(pool,actors[0],room.code,0),target=await getRoomSync(pool,actors[1],room.code,0);
 assert.equal(owner.room.state.inspection.cards[0].value,4);
 assert.equal(target.room.state.inspection.cards[0].value,null);
 assert.deepEqual(owner.room.state.legalActions,[{type:'continue'}]);
 assert.deepEqual(target.room.state.legalActions,[]);
 assert.deepEqual(owner.room.state.players[0].hand,[9]);
 const saved=(await pool.query('select state from game_matches where id=$1',[room.id])).rows[0].state;
 assert.equal(saved.inspection.cards[0].value,4);assert.deepEqual(saved.deck,[4,4,4]);
 for(const frame of played.frames)assert.ok(frame.state.inspection.cards.every(c=>c.value===null));
 const input={commandId:randomUUID(),expectedVersion:owner.room.version,action:{type:'continue'}};
 await assert.rejects(commandMatch(pool,actors[1],sessions[1],room.code,input),{code:'NOT_YOUR_TURN'});
 const [a,b]=await Promise.all([1,2].map(()=>commandMatch(pool,actors[0],sessions[0],room.code,input)));
 assert.deepEqual(wire(a),wire(b));
 const done=await getMatch(pool,actors[1],room.code);
 assert.equal(done.state.inspection,null);assert.equal(done.state.turn,1);assert.deepEqual(done.state.players[1].hand,[4,4]);
 const events=(await pool.query('select event from game_match_events where match_id=$1',[room.id])).rows;
 for(const {event} of events)if(event.state.inspection)assert.ok(event.state.inspection.cards.every(c=>c.value===null));
});

test('PostgreSQL: Chanceler persiste cada devolução, retoma a decisão e mantém os slots privados',async t=>{
 const {pool,actors,sessions,lobby}=await environment(t);
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 const room=await createMatch(pool,actors[0],sessions[0],{requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode:'modern',brutal:false},development:true,entryAmount:0});
 const {inviteLobbyPlayer}=await import('../../dist/modules/matches/service.js');
 await inviteLobbyPlayer(pool,actors[0],sessions[0],room.code,actors[1]);
 await lobby(room.code,1,'join');
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 const ready=await getMatch(pool,actors[0],room.code);
 const started=await lobby(room.code,0,'start',{expectedVersion:ready.version});
 const {createLove}=await import('../../dist/modules/games/love-letter/engine.js');
 const state=createLove([{name:'A',kind:'human'},{name:'B',kind:'human'}],'modern');
 state.turn=0;state.players[0].hand=[6,9];state.players[1].hand=[4];state.deck=[1,2,3,4];
 await pool.query('update game_matches set state=$2 where id=$1',[room.id,JSON.stringify(state)]);
 const command=(actor,input)=>commandMatch(pool,actors[actor],sessions[actor],room.code,input);
 const readSaved=async()=>(await pool.query('select state from game_matches where id=$1',[room.id])).rows[0].state;
 const played=await command(0,{commandId:randomUUID(),expectedVersion:started.version,action:{type:'play',card:6}});
 const input={commandId:randomUUID(),expectedVersion:played.match.version,action:{type:'return',slot:2}};
 await assert.rejects(command(1,input),{code:'NOT_YOUR_TURN'});
 const [first,retry]=await Promise.all([command(0,input),command(0,input)]);
 assert.deepEqual(wire(first),wire(retry));
 assert.equal(first.match.version,played.match.version+1);
 assert.equal(first.match.state.returnSlot,undefined);
 const saved=await readSaved();
 assert.deepEqual(saved.players[0].hand,[9,3]);assert.deepEqual(saved.deck,[4,1,2]);assert.equal(saved.turn,0);
 const resumed=(await getRoomSync(pool,actors[0],room.code,0)).room;
 assert.equal(resumed.version,first.match.version);assert.equal(resumed.state.pending,true);
 assert.equal(resumed.state.returnSlot,2);
 assert.deepEqual(resumed.state.players[0].hand,[9,3]);
 assert.deepEqual(resumed.state.legalActions,[{type:'return',slot:0},{type:'return',slot:1}]);
 const opponent=await getRoomSync(pool,actors[1],room.code,played.match.version);
 assert.equal(opponent.room.state.returnSlot,undefined);
 assert.equal(opponent.room.state.players[0].hand,null);assert.equal(opponent.room.state.players[0].handCount,2);
 assert.deepEqual(opponent.room.state.legalActions,[]);
 assert.equal(opponent.frames.length,1);
 assert.deepEqual(opponent.frames[0].action,{type:'step'});
 assert.equal(opponent.frames[0].state.returnSlot,undefined);
 assert.ok(opponent.frames[0].state.players.every(player=>player.hand===null));
 await assert.rejects(command(0,{...input,commandId:randomUUID()}),{code:'VERSION_CONFLICT'});
 const second=await command(0,{commandId:randomUUID(),expectedVersion:resumed.version,action:{type:'return',slot:1}});
 assert.equal(second.match.version,resumed.version+1);assert.equal(second.match.state.pending,false);
 assert.equal(second.frames.length,1);assert.deepEqual(second.frames[0].action,{type:'step'});
 const done=await readSaved();
 assert.deepEqual(done.players[0].hand,[9]);assert.deepEqual(done.players[1].hand,[4,2]);assert.deepEqual(done.deck,[3,4,1]);
});

async function fundTestPlayers(pool, actors) {
  const { grantInitialBalance } = await import("../../dist/modules/economy/service.js");
  const client = await pool.connect();
  try {
    await client.query("begin");
    for (const actor of actors) await grantInitialBalance(client, actor);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally { client.release(); }
}

test("PostgreSQL: no prazo do abandono, empate mantém o pote e 3 de 4 aprovações devolvem as entradas uma única vez", async t => {
  const { pool, actors, sessions, lobby } = await environment(t);
  const { collectiveCancellation } = await import("../../dist/modules/matches/service.js");
  const { expireCancellations } = await import("../../dist/modules/matches/cancellation.js");
  await fundTestPlayers(pool, actors);
  const room = await createMatch(pool, actors[0], sessions[0], { requestId: randomUUID(), game: "flip7",
    capacity: 4, options: { mode: "classic", brutal: false }, entryAmount: 5 });
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values ($1,$2,$3,now()+interval '1 hour')", [randomUUID(),room.id,actors[0]]);
  for (const index of [1,2,3]) await lobby(room.code,index,"join");
  const read = async () => (await getRoomSync(pool, actors[0], room.code)).room;
  const submit = (index, version, extra = {}) => collectiveCancellation(pool,actors[index],sessions[index],room.code,
    {commandId:randomUUID(),expectedVersion:version,...extra});
  await lobby(room.code,0,"start",{expectedVersion:(await read()).version});
  for (const yes of [2,3]) {
    await submit(0,(await read()).version);
    const current = await read();
    const proposalId = current.cancellation.id;
    await Promise.all(actors.slice(1,yes).map((_,i) => submit(i+1,current.version,{proposalId,accept:true})));
    await expireCancellations(pool);
    assert.equal((await read()).cancellation.acceptedUserIds.length,yes);
    await pool.query("update game_match_cancellations set created_at=clock_timestamp()-interval '60 seconds' where id=$1",[proposalId]);
    await assert.rejects(submit(3,(await read()).version,{proposalId,accept:false}),{code:"PROPOSAL_EXPIRED"});
    await Promise.all([expireCancellations(pool),expireCancellations(pool)]);
    const updated = await read();
    assert.equal(updated.cancellation,null);
    assert.equal(updated.status,yes===2?"playing":"abandoned");
    assert.equal(updated.settlement,yes===2?"pending":"refunded");
    const audit = await pool.query("select status from game_match_cancellations where id=$1",[proposalId]);
    assert.equal(audit.rows[0].status,yes===2?"closed":"accepted");
  }
  const refunds = await pool.query("select count(*)::int as total from wallet_operations where scope='match-refund' and reference=$1",[room.code]);
  assert.equal(refunds.rows[0].total,4);
});

test("PostgreSQL: dois inícios pagos simultâneos respeitam o saldo compartilhado", async t => {
  const { pool, actors, sessions, createFor, lobby } = await environment(t);
  const { collectiveCancellation } = await import("../../dist/modules/matches/service.js");
  await fundTestPlayers(pool, actors.slice(0,3));
  const starts = [];
  for (const host of [0,2]) {
    const room = await createFor(host,2);
    const settings = {capacity:2,options:room.options,entryAmount:25,expectedVersion:room.version};
    await lobby(room.code,host,"update",settings);
    const joined = await lobby(room.code,1,"join");
    starts.push({room:joined,host});
  }
  const results = await Promise.allSettled(starts.map(({room,host})=>lobby(room.code,host,"start",{expectedVersion:room.version})));
  const failed = results.findIndex(result=>result.status==="rejected");
  assert.ok(failed>=0);
  assert.equal(results[failed].reason.code,"INSUFFICIENT_FUNDS");
  const winner = starts[1-failed];
  assert.equal(results[1-failed].status,"fulfilled");
  const running = await getMatch(pool,actors[1],winner.room.code);
  assert.equal(running.potTotal,50);
  assert.equal((await getMatch(pool,actors[1],starts[failed].room.code)).status,"lobby");
  assert.equal((await pool.query("select balance from wallet_accounts where user_id=$1",[actors[1]])).rows[0].balance,"5");
  await collectiveCancellation(pool,actors[1],sessions[1],running.code,{commandId:randomUUID(),expectedVersion:running.version});
  const voting = await getMatch(pool,actors[winner.host],running.code);
  await collectiveCancellation(pool,actors[winner.host],sessions[winner.host],running.code,{commandId:randomUUID(),expectedVersion:voting.version,proposalId:voting.cancellation.id,accept:true});
});

for (const mode of ['classic','modern']) test(`PostgreSQL Love Letter ${mode}: entrada, aceite, cobrança e prêmio em Croins`,async t=>{
 const {pool,actors,sessions,lobby}=await environment(t);
 const {transferCroins}=await import('../../dist/modules/wallet/service.js');
 const {botLove}=await import('../../dist/modules/games/love-letter/engine.js');
 const {loveDriver}=await import('../../dist/modules/games/love-letter/driver.js');
 for(const userId of actors.slice(0,2)){
  const {rows:[{id}]}=await pool.query("insert into wallet_accounts(user_id,kind) values($1,'user') returning id",[userId]);
  await transferCroins(pool,{scope:'love-test-grant',idempotencyKey:randomUUID(),from:'00000000-0000-4000-8000-000000000001',to:id,actorAccountId:id,amount:30,reason:'Test grant',reference:userId});
 }
 const input={requestId:randomUUID(),game:'love-letter',capacity:2,options:{mode,brutal:false},entryAmount:0};
 await pool.query("update users set role='admin' where id=$1",[actors[0]]);
 await assert.rejects(createMatch(pool,actors[0],sessions[0],{...input,development:true,entryAmount:5}),{code:'TEST_ECONOMY'});
 await pool.query("update users set role='user' where id=$1",[actors[0]]);
 const room=await createMatch(pool,actors[0],sessions[0],input);
 await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')",[randomUUID(),room.id,actors[0]]);
 let current=await lobby(room.code,1,'join');
 current=await lobby(room.code,0,'update',{expectedVersion:current.version,capacity:2,options:input.options,entryAmount:5});
 await assert.rejects(lobby(room.code,0,'start',{expectedVersion:current.version}),{code:'ENTRY_NOT_CONFIRMED'});
 current=await lobby(room.code,1,'confirm-entry',{expectedVersion:current.version,entryAmount:5});
 current=await lobby(room.code,0,'start',{expectedVersion:current.version});
 assert.equal(current.potTotal,10);assert.equal(current.settlement,'pending');
 const balances=async()=> (await pool.query("select user_id,balance from wallet_accounts where user_id=any($1::uuid[])",[actors.slice(0,2)])).rows;
 assert.ok((await balances()).every(row=>Number(row.balance)===25));
 let last;
 for(let step=0;step<1500;step++){
  const {rows:[row]}=await pool.query('select state,version,status from game_matches where id=$1',[room.id]);
  if(row.status==='finished')break;
  const seat=loveDriver.decision(row.state).seat;
  const command={commandId:randomUUID(),expectedVersion:row.version,action:botLove(row.state)};
  const reply=await commandMatch(pool,actors[seat],sessions[seat],room.code,command);
  last={seat,command,reply};
 }
 const final=await getMatch(pool,actors[0],room.code);
 assert.equal(final.status,'finished');assert.equal(final.settlement,'paid');
 assert.equal(final.payouts.reduce((sum,payout)=>sum+payout.amount,0),10);
 for(const row of await balances()){
  const seat=actors.indexOf(row.user_id);
  assert.equal(Number(row.balance),25+(final.payouts.find(payout=>payout.seat===seat)?.amount??0));
 }
 const before=await balances();
 assert.deepEqual(await commandMatch(pool,actors[last.seat],sessions[last.seat],room.code,last.command),last.reply);
 assert.deepEqual(await balances(),before);
});

test("Flip 7 Casual: vagas individuais, sessão local e resultado fora das estatísticas", async t => {
  const { pool, actors, sessions, create, lobby } = await environment(t);
  const official = await create(4);
  const input = { requestId: randomUUID(), game: "flip7", casual: true, capacity: 4, options: { mode: "classic", brutal: false } };
  await assert.rejects(createMatch(pool, actors[0], sessions[0], { ...input, entryAmount: 1 }), { code: "CASUAL_CONFIGURATION" });
  const add = (name, kind, expectedVersion) => ({ commandId: randomUUID(), expectedVersion, change: { type: "add", settings: { kind, name } } });
  for (const kind of ["bot", "guest"]) {
    await assert.rejects(changeCasualSeat(pool, actors[0], sessions[0], official.code, add("Nina", kind, 1)), { code: "CASUAL_ONLY" });
  }
  await assert.rejects(createMatch(pool, actors[0], sessions[0], input), { code: "LOBBY_EXISTS" });
  await lobby(official.code, 0, "close", { expectedVersion: official.version });
  const casual = await createMatch(pool, actors[0], sessions[0], input);
  assert.equal(casual.casual, true);
  assert.equal(casual.development, false);
  assert.equal(casual.entryAmount, 0);
  await assert.rejects(pool.query("update game_matches set casual=false where id=$1", [casual.id]), /mode is immutable/);
  await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,now()+interval '1 hour')", [randomUUID(), casual.id, actors[0]]);
  const edit = (command, actor = 0, code = casual.code) => changeCasualSeat(pool, actors[actor], sessions[actor], code, command);
  await assert.rejects(edit(add("Nina", "bot", 1), 1), { code: "HOST_ONLY" });
  const request = add("Nina", "bot", 1);
  const withBot = await edit(request);
  assert.deepEqual(await edit(request), withBot);
  const bot = withBot.participants.find(person => person.bot);
  const withGuest = await edit(add("Bia", "guest", withBot.version));
  const added = await edit({ commandId: randomUUID(), expectedVersion: withGuest.version,
    change: { type: "edit", participantId: bot.userId, settings: { kind: "bot", name: "Atlas" } } });
  const extra = await edit(add("Lua", "bot", added.version));
  await assert.rejects(edit(add("Ivo", "guest", extra.version)), { code: "LOBBY_FULL" });
  const freed = await edit({ commandId: randomUUID(), expectedVersion: extra.version,
    change: { type: "remove", participantId: extra.participants.find(person => person.displayName === "Lua").userId } });
  assert.equal(freed.participants.length, 3);
  await inviteLobbyPlayer(pool, actors[0], sessions[0], casual.code, actors[1]);
  const finalLobby = await lobby(casual.code, 1, "join");
  await assert.rejects(lobby(casual.code, 0, "update", { expectedVersion: finalLobby.version, capacity: 4, options: input.options, entryAmount: 1 }),
    { code: "ECONOMY_UNAVAILABLE" });
  const alternateSession = tokenHash(newToken());
  await pool.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [alternateSession, actors[0]]);
  await assert.rejects(lobbyAction(pool, actors[0], alternateSession, casual.code, "start",
    { commandId: randomUUID(), expectedVersion: finalLobby.version }), { code: "LOCAL_SESSION_REQUIRED" });
  let room = await lobby(casual.code, 0, "start", { expectedVersion: finalLobby.version });
  await assert.rejects(edit(add("Lua", "bot", room.version)), { code: "LOBBY_CLOSED" });
  const guest = room.participants.find(person => person.displayName === "Bia");
  assert.equal(room.state.players.find(person => person.name === "Atlas").kind, "normal");
  assert.deepEqual((await getRoomSync(pool, actors[0], room.code, 0, sessions[0])).room.controlledSeats, [0, guest.seat]);
  assert.deepEqual((await getRoomSync(pool, actors[0], room.code, 0, alternateSession)).room.controlledSeats, [0]);
  assert.equal((await getRoomSync(pool, actors[2], room.code, 0, sessions[2])).room.controlledSeats, undefined);
  const onlineSeat = room.participants.find(person => person.userId === actors[1]).seat;
  assert.deepEqual((await getRoomSync(pool, actors[1], room.code, 0, sessions[1])).room.controlledSeats, [onlineSeat]);
  await assert.rejects(commandMatch(pool, actors[0], alternateSession, room.code,
    { commandId: randomUUID(), expectedVersion: room.version, seat: guest.seat, action: { type: "stay" } }), { code: "NOT_FOUND" });
  let guestMoves = 0;
  for (let step = 0; room.status === "playing" && step < 500; step++) {
    const { rows: [{ state }] } = await pool.query("select state from game_matches where id=$1", [room.id]);
    const seat = state.bonusChoice ?? state.pending?.source ?? state.turn;
    if (seat === guest.seat) guestMoves++;
    const actor = seat === onlineSeat ? 1 : 0;
    const result = await commandMatch(pool, actors[actor], sessions[actor], room.code,
      { commandId: randomUUID(), expectedVersion: room.version, seat, action: botAction(state) });
    room = result.match;
  }
  assert.ok(guestMoves > 0);
  assert.equal(room.status, "finished");
  const { rows: [archive] } = await pool.query("select game_id,casual,valid_for_stats from game_match_archives where id=$1", [room.id]);
  assert.equal(archive.casual, true);
  assert.equal(archive.valid_for_stats, false);
  assert.equal((await pool.query("select 1 from game_match_stakes where match_id=$1", [room.id])).rowCount, 0);
  assert.ok((await readAccountHistory(pool, actors[0], 20, 0)).items.some(item => item.matchCode === room.code && item.description.includes("Casual")));
  assert.equal((await readGameHistory(pool, archive.game_id, { source: "official", status: "all", q: room.code, limit: 10, offset: 0 })).items.length, 0);
  const replay = await readOwnMatchReplay(pool, actors[0], room.code, 0, 100);
  assert.equal(replay.match.casual, true);
  assert.ok(replay.match.players.some(person => person.name === "Atlas" && person.bot));
  assert.ok(replay.frames.length > 0);
  assert.equal((await getFinishedMatchReplay(pool, null, room.code, 0, 100)).match.casual, true);
});
