import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { historyItem, readGameHistory, readMatchReplay, readOwnMatchReplay } from "../dist/modules/admin/match-history.js";
import { flip7Driver } from "../dist/modules/games/flip7/driver.js";
import { gameDriver } from "../dist/modules/games/registry.js";
import { managementRoutes } from "../dist/modules/admin/routes.js";
import { tokenHash } from "../dist/modules/auth/security.js";
import { createApp } from "../dist/app.js";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { spyfallCatalog } from "./fixtures/spyfall.mjs";
const gameId=randomUUID(),id=randomUUID();
function row(status="finished") {
 const state=flip7Driver.project(flip7Driver.create({setup:[{name:"Um",kind:"human"},{name:"Dois",kind:"human"}],options:{mode:"classic",brutal:false}},"Um"));
 state.phase="over";state.players.forEach(p=>p.total=210);
 return {id,game_id:gameId,code:"ABCDEF123456",rules_version:1,status,options:{mode:"classic",brutal:false},participants:[{seat:0,userId:randomUUID(),name:"Nome original"},{seat:1,userId:null,name:"Dois"}],state,started_at:new Date(),ended_at:new Date(),frame_count:3};
}
test("histórico mantém identidade, empates e resultado sem conceder vitória a abandonos",()=>{
 const saved=row();saved.state.players[1].kind="normal";
 const result=historyItem(saved);
 assert.equal(result.players[0].name,"Nome original");assert.deepEqual(result.players.map(p=>p.winner),[true,true]);
 assert.equal(result.players[1].bot,true);assert.equal(result.players[1].userId,null);
 assert.deepEqual(historyItem({...saved,status:"abandoned"}).players.map(p=>p.winner),[false,false]);
 assert.equal(historyItem(saved).validForStats,true);
 assert.equal(historyItem({...saved,valid_for_stats:false}).validForStats,false);
 assert.equal(historyItem({...saved,development:true}).validForStats,null);
 assert.equal(historyItem({...saved,status:"abandoned"}).validForStats,null);
 assert.equal("state" in result,false);
});
test("replay restringe jogo/partida e reverte consulta em caso de ausência",async()=>{
 const calls=[];
 const pool={connect:async()=>({query:async(sql,params)=>{calls.push([sql,params]);return {rows:[]};},release:()=>calls.push(["release"])})};
 await assert.rejects(readMatchReplay(pool,gameId,id,0,100),{code:"NOT_FOUND"});
 assert.deepEqual(calls[1][1],[gameId,id]);assert.equal(calls.at(-2)[0],"rollback");assert.equal(calls.at(-1)[0],"release");
});
test("replay do Spyfall usa apenas a projeção pública persistida", async () => {
 const driver = gameDriver("spyfall");
 const setup = ["Ana", "Beto", "Clara"].map(name => ({ name, kind: "human" }));
 const options = { mode: "investigation" };
 const state = driver.project(driver.create({ setup, options, content: spyfallCatalog() }, "Ana"));
 const saved = { ...row(), development: true, rules_version: driver.rulesVersion, options, state, participants: [] };
 const event = { version: 2, action: { type: "start" }, state };
 const pool = { connect: async () => ({
   query: async sql => ({ rows: sql.startsWith("select event from game_test_archive_frames") ? [{ event }] : sql.includes("from game_test_archives m") ? [saved] : [] }),
   release() {},
 }) };
 const replay = await readMatchReplay(pool, gameId, id, 0, 100);
 assert.equal(replay.match.game, "spyfall");
 assert.equal(replay.finalState.identity, null);
 assert.deepEqual(replay.frames, [event]);
});
test("visitantes e usuários comuns não acessam histórico administrativo",async()=>{
 for(const actor of [null,{id:randomUUID(),role:"user"}]) {
  const app=Fastify();await app.register(cookie);
  await app.register(managementRoutes,{pool:{query:()=>{throw Error("Não deve consultar histórico");}},sessionName:"session",current:async()=>actor,limit:async()=>true});
  for(const url of [`/api/v1/admin/games/${gameId}/matches`,`/api/v1/admin/games/${gameId}/matches/${id}`])assert.equal((await app.inject({url})).statusCode,404);
  assert.equal((await app.inject({method:"PATCH",url:`/api/v1/admin/games/${gameId}/matches/${id}/validity`,payload:{validForStats:false}})).statusCode,404);
  assert.equal((await app.inject({method:"POST",url:`/api/v1/admin/games/${gameId}/matches/${id}/cancel`})).statusCode,404);
  await app.close();
 }
});

test("admin muda a validade com sessão confirmada e registra apenas mudanças reais", async () => {
 const actor = { id: randomUUID(), role: "admin", status: "active" };
 const token = "fixture-session";
 const changes = [];
 let validForStats = true;
 let commits = 0;
 const pool = { connect: async () => ({
   async query(sql, params) {
     if (sql === "commit") commits++;
     if (sql.startsWith("select id, role, status")) return { rows: [actor] };
     if (sql.startsWith("select 1 from sessions")) {
       assert.deepEqual(params, [actor.id, tokenHash(token)]);
       return { rows: [{}] };
     }
     if (sql.startsWith("select valid_for_stats")) {
       assert.deepEqual(params, [id, gameId]);
       return { rows: [{ valid_for_stats: validForStats }] };
     }
     if (sql.startsWith("update game_match_archives")) validForStats = params[1];
     if (sql.startsWith("insert into admin_audit")) changes.push([params[0], params[1], params[2], JSON.parse(params[4])]);
     return { rows: [] };
   },
   release() {},
 }) };
 const app = Fastify();
 try {
   await app.register(cookie);
   await app.register(managementRoutes, { pool, sessionName: "session", current: async () => actor, limit: async () => true });
   const change = validForStats => app.inject({ method: "PATCH", url: `/api/v1/admin/games/${gameId}/matches/${id}/validity`, cookies: { session: token }, payload: { validForStats } });
   assert.equal((await change("false")).statusCode, 400);
   for (const value of [false, false, true]) {
     const response = await change(value);
     assert.equal(response.statusCode, 200);
     assert.deepEqual(response.json(), { validForStats: value });
   }
   assert.equal(commits, 3);
   assert.deepEqual(changes, [
     [actor.id, id, "match.validity", { gameId, before: true, after: false }],
     [actor.id, id, "match.validity", { gameId, before: false, after: true }],
   ]);
 } finally { await app.close(); }
});

test("histórico resolve avatares em lote e preserva identidade sem conta ou imagem", async () => {
 const first=row(), extra=row();
 const calls=[];
 const avatarKey=`${first.participants[0].userId}.webp`;
 const pool={query:async(sql,params)=>{
   calls.push([sql,params]);
   return {rows:sql.includes("as hat_image_id from users u")?[{id:first.participants[0].userId,avatar_key:avatarKey}]:[first,extra]};
 }};
 const result=await readGameHistory(pool,gameId,{offset:0,limit:1,q:"",status:"all"});
 assert.equal(result.hasMore,true);assert.equal(result.items.length,1);
 assert.equal(calls.length,2);
 assert.deepEqual(calls[1][1],[[first.participants[0].userId]]);
 assert.equal(result.items[0].players[0].avatarUrl,`/api/v1/avatars/${avatarKey}`);
 assert.equal(result.items[0].players[0].name,"Nome original");
 assert.equal(result.items[0].players[1].avatarUrl,null);
 assert.equal(historyItem(first).players[0].avatarUrl,null);
});

test("cancelamento administrativo exige sessão ativa e registra uma única auditoria", async () => {
 const actor = { id: randomUUID(), role: "admin", status: "active" };
 const token = "fixture-session";
 const match = { code: "ABCDEF112233", status: "playing", development: false };
 let activeSession = false;
 const actions = [];
 const pool = { connect: async () => ({
   async query(sql, params) {
     if (sql.startsWith("select id, role, status")) return { rows: [actor] };
     if (sql.startsWith("select 1 from sessions")) {
       assert.deepEqual(params, [actor.id, tokenHash(token)]);
       return { rows: activeSession ? [{}] : [] };
     }
     if (sql.trim().startsWith("select code,status,development")) {
       assert.deepEqual(params, [id, gameId]);
       return { rows: [match] };
     }
     if (sql.startsWith("update game_matches")) {
       actions.push("close");
       match.status = "abandoned";
     }
     if (sql.startsWith("insert into admin_audit")) {
       assert.deepEqual(params.slice(0, 3), [actor.id, id, "match.cancel"]);
       actions.push("audit");
     }
     if (sql.startsWith("select 1 from admin_audit")) return { rows: actions.includes("audit") ? [{}] : [] };
     return { rows: [] };
   },
   release() {},
 }) };
 const app = createApp(async () => {});
 try {
   await app.register(cookie);
   await app.register(managementRoutes, { pool, sessionName: "session", current: async () => actor, limit: async () => true });
   const request = { method: "POST", url: `/api/v1/admin/games/${gameId}/matches/${id}/cancel`, cookies: { session: token } };
   const cancel = () => app.inject({ ...request, headers: { "content-type": "application/json" }, payload: "{}" });
   assert.equal((await cancel()).statusCode, 404);
   activeSession = true;
   match.status = "finished";
   assert.equal((await cancel()).statusCode, 409);
   match.status = "playing";
   const invalid = await app.inject({ ...request, headers: { "content-type": "" } });
   assert.equal(invalid.statusCode, 415);
   assert.equal(invalid.json().error.message, "Requisição inválida.");
   assert.deepEqual(actions, []);
   assert.deepEqual((await cancel()).json(), { ok: true });
   assert.deepEqual((await cancel()).json(), { ok: true });
   assert.deepEqual(actions, ["close", "audit"]);
 } finally { await app.close(); }
});

test("replay pessoal usa o arquivo, inclui projeção pública e pagina frames após autorizar", async () => {
 const saved=row();const actor=saved.participants[0].userId;
 const calls=[];
 const pool={connect:async()=>({query:async(sql,params)=>{
   calls.push([sql,params]);
   if(sql.startsWith("select a.*")){
     assert.ok(sql.includes("p->>'userId'=$1::text"));assert.deepEqual(params,[actor,saved.code]);
     assert.ok(sql.includes("a.code=$2"));
     return {rows:[saved]};
   }
   if(sql.startsWith("select event")){assert.deepEqual(params,[id,101,100]);return {rows:[]};}
   return {rows:[]};
 },release(){}})};
 const result=await readOwnMatchReplay(pool,actor,saved.code,100,100);
 assert.equal(result.match.id,id);assert.equal(result.offset,100);
 assert.deepEqual(result.finalState,saved.state);
 assert.equal(result.match.players[0].name,"Nome original");
 assert.equal(JSON.stringify(result).includes('"deck"'),false);
 assert.equal(calls.at(-1)[0],"commit");
});

test("interna prioriza nome de exibição, depois username, sem alterar arquivo ou frames", async () => {
 const saved=row();
 const before=structuredClone(saved);
 const userId=saved.participants[0].userId;
 let displayName="Nome da pessoa";
 const pool={connect:async()=>({query:async sql=>{
   if(sql.startsWith("select a.*"))return {rows:[saved]};
   if(sql.includes("as hat_image_id from users u"))return {rows:[{id:userId,display_name:displayName,username:"login",avatar_key:null}]};
   return {rows:[]};
 },release(){}})};
 assert.equal((await readMatchReplay(pool,gameId,id,0,100)).match.players[0].name,"Nome da pessoa");
 displayName="   ";
 const replay=await readMatchReplay(pool,gameId,id,0,100);
 assert.equal(replay.match.players[0].name,"login");
 assert.equal(replay.match.players[1].name,"Dois");
 assert.deepEqual(replay.finalState,saved.state);
 assert.deepEqual(saved,before);
 assert.equal(historyItem(saved).players[0].name,"Nome original");
});

test("testes antigos sem datas confiáveis não inventam duração; tempo ativo fica separado",()=>{
 const saved={...row(),development:true,started_at:new Date('2026-01-01T00:00:00Z'),ended_at:new Date('2026-01-01T01:00:00Z')};
 assert.equal(historyItem({...saved,duration_seconds:null}).durationSeconds,null);
 const timed=historyItem({...saved,duration_seconds:3600,active_seconds:120});
 assert.equal(timed.durationSeconds,3600);assert.equal(timed.activeDurationSeconds,120);
 assert.equal(timed.development,true);
 assert.equal(historyItem({...saved,development:false}).durationSeconds,3600);
});
