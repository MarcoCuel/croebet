import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../../dist/db/client.js';
import { readRanking } from '../../dist/modules/rankings/service.js';
import { readProfileActivity } from '../../dist/modules/auth/profile-activity.js';
import { readAchievementMetrics } from '../../dist/modules/achievements/metrics.js';
import { setMatchValidity } from '../../dist/modules/admin/match-history.js';

test('PostgreSQL: rankings agregam empates, bots, saldo e derrotas sem depender de Croins, com paginação e período', async t => {
  if (!process.env.TEST_DATABASE_URL) throw Error('Configure TEST_DATABASE_URL com banco exclusivo identificado como test.');
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  t.after(() => pool.end());
  assert.equal((await pool.query('select environment from application_environment where id=1')).rows[0]?.environment,'test');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`create temporary table users (id uuid,username text,display_name text,avatar_key text,status text,deletion_scheduled_at timestamptz,role text default 'user') on commit drop;
      create temporary table sessions (user_id uuid, token_hash text, expires_at timestamptz, idle_expires_at timestamptz) on commit drop;
      create temporary table admin_audit (id integer generated always as identity, actor_id uuid, target_id uuid, action text, reason text, details jsonb) on commit drop;
      create temporary table wallet_accounts (user_id uuid,kind text,balance bigint,id uuid default gen_random_uuid()) on commit drop;
      create temporary table daily_claims (account_id uuid,claimed_at timestamptz) on commit drop;
      create temporary table coupon_redemptions (account_id uuid,created_at timestamptz) on commit drop;
      create temporary table games (id uuid,slug text,module_id text) on commit drop;
      create temporary table game_match_archives (id uuid default gen_random_uuid(),game_id uuid,status text,ended_at timestamptz,participants jsonb,state jsonb,beta boolean not null default false,casual boolean not null default false,valid_for_stats boolean not null default true) on commit drop;
      create temporary table game_test_archives (like game_match_archives including defaults) on commit drop;
      create temporary table game_match_archive_frames (match_id uuid,version int,event jsonb) on commit drop;
      create temporary table game_match_stakes (entry_amount bigint,payouts jsonb,contributions jsonb,status text,settled_at timestamptz) on commit drop;`);
    const ids = Array.from({length:13},(_,i)=>`93089d02-0b34-4b78-9d3e-f2679c190b${String(i).padStart(2,'0')}`);
    const flip7Game='93089d02-0b34-4b78-9d3e-f2679c190b70',loveGame='93089d02-0b34-4b78-9d3e-f2679c190b71';
    await client.query("insert into games values($1,'flip7','flip7'),($2,'love-letter','love-letter')",[flip7Game,loveGame]);
    for (let i=0;i<ids.length;i++) {
      await client.query("insert into users values($1,$2,$2,null,$3,null)",[ids[i],`Player${String(i).padStart(2,'0')}`,i===12?'suspended':'active']);
      await client.query("insert into wallet_accounts (user_id,kind,balance) values($1,'user',$2)",[ids[i],100-i]);
    }
    const people = ids.slice(0,3).map((userId,seat)=>({userId,seat}));
    const archive = async (gameId,players,status='finished',old=false) => (await client.query(`insert into game_match_archives (game_id,status,ended_at,participants,state) values($1,$2,case when $5 then date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '1 second' else now() end,$3,$4) returning id`,[gameId,status,JSON.stringify(people),JSON.stringify(Array.isArray(players)?{phase:'over',players}:players),old])).rows[0].id;
    const tied = [{kind:'human',total:200},{kind:'human',total:200},{kind:'human',total:100}];
    const finished = await archive(flip7Game,tied);
    const replaced = await archive(flip7Game,[{kind:'normal',total:250},{kind:'human',total:200},{kind:'human',total:100}]);
    const abandoned = await archive(flip7Game,tied,'abandoned');
    const older = await archive(flip7Game,tied,'finished',true);
    const casual = await archive(flip7Game,tied);
    await client.query("update game_match_archives set casual=true,valid_for_stats=false where id=$1", [casual]);
    let result = await readRanking(client,{category:'wins',period:'month',page:1},ids[2]);
    assert.deepEqual(result.items.map(x=>[x.userId,x.value,x.position]),[[ids[0],1,1],[ids[1],1,1]]);
    assert.equal(result.own,null);
    result=await readRanking(client,{category:'wins',period:'all',page:1});
    assert.equal(result.items[0].value,2);
    // Losing twice outranks a player with fewer losses, regardless of stakes.
    result=await readRanking(client,{category:'losers',period:'month',page:1},ids[2]);
    assert.deepEqual(result.items.map(x=>[x.userId,x.value,x.position]),[[ids[2],2,1],[ids[1],1,2]]);
    assert.equal(result.own.value,2);
    result=await readRanking(client,{category:'losers',period:'all',page:1});
    assert.equal(result.items[0].value,3);
    // Love Letter uses final winner seats, including shared victories.
    const love = await archive(loveGame,{phase:'over',winners:[0,1],players:people.map(()=>({kind:'human',tokens:4}))});
    await archive(loveGame,{phase:'over',winners:[2],players:[{kind:'bot',tokens:0},{kind:'human',tokens:0},{kind:'human',tokens:4}]});
    await archive(flip7Game,tied,'playing');
    await archive(flip7Game,{phase:'playing',players:tied});
    // O filtro por jogo separa vitórias arquivadas pelo slug do catálogo.
    result=await readRanking(client,{category:'wins',period:'all',page:1,game:'flip7'});
    assert.deepEqual(result.items.map(x=>[x.userId,x.value]),[[ids[0],2],[ids[1],2]]);
    result=await readRanking(client,{category:'wins',period:'all',page:1,game:'love-letter'});
    assert.deepEqual(result.items.map(x=>[x.userId,x.value,x.position]),[[ids[0],1,1],[ids[1],1,1],[ids[2],1,1]]);
    assert.deepEqual((await readRanking(client,{category:'wins',period:'all',page:1,game:'inexistente'})).items,[]);
    const stake = async (entry,payouts,status='paid') => client.query('insert into game_match_stakes values($1,$2,$3,$4,now())',[entry,JSON.stringify(payouts),JSON.stringify(people),status]);
    await stake(10,[{seat:0,amount:30,house:false}]);
    await stake(5,[{seat:1,amount:15,house:false}]);
    await stake(5,[{seat:2,amount:15,house:true}]);
    await stake(100,[],'pending'); await stake(100,[],'refunded');
    result=await readRanking(client,{category:'losers',period:'month',page:1});
    assert.deepEqual(result.items.map(x=>[x.userId,x.value]),[[ids[2],3],[ids[1],2]]);
    result=await readRanking(client,{category:'richest',period:'month',page:1},ids[11]);
    assert.equal(result.period,'all'); assert.equal(result.items.length,10); assert.equal(result.hasMore,true);
    assert.equal(result.own.position,12); assert.equal(result.own.value,89);
    result=await readRanking(client,{category:'richest',period:'all',page:2},ids[0]);
    assert.equal(result.items.length,2); assert.equal(result.hasMore,false); assert.equal(result.own.position,1);
    result=await readRanking(client,{category:'richest',period:'all',page:1,limit:100});
    assert.equal(result.items.length,12); assert.equal(result.hasMore,false);
    result=await readRanking(client,{category:'richest',period:'all',page:2,limit:5},ids[11]);
    assert.deepEqual(result.items.map(item=>item.userId),ids.slice(5,10));
    assert.equal(result.hasMore,true); assert.equal(result.own.position,12);

    const writeFrames = async (match, states) => {
      for (const [index, state] of states.entries()) {
        await client.query('insert into game_match_archive_frames values ($1,$2,$3)', [match, index + 1, JSON.stringify({ state })]);
      }
    };
    const bot = [{kind:'normal'},...tied.slice(1)];
    await writeFrames(finished, [
      {round:1,flip7:null,players:tied},
      {round:1,flip7:0,players:tied,phase:'playing'}, // Brutal, antes da escolha do bônus.
      {round:1,flip7:0,players:tied,phase:'summary'},
      {round:2,flip7:0,players:tied,phase:'summary'},
      {round:3,flip7:1,players:tied,phase:'over'},
    ]);
    await writeFrames(replaced, [
      {round:1,flip7:0,players:tied,phase:'playing'},
      {round:1,flip7:0,players:bot,phase:'summary'},
      {round:2,flip7:0,players:bot,phase:'over'},
    ]);
    for (const match of [abandoned, older, love]) {
      await writeFrames(match, [{round:1,flip7:1,players:tied,phase:'summary'}]);
    }
    result = await readRanking(client, {category:'flip7s',period:'month',page:1,game:'flip7'}, ids[1]);
    assert.deepEqual(result.items.map(x=>[x.userId,x.value,x.games]), [[ids[0],3,2],[ids[1],1,2]]);
    assert.equal(result.own.value,1);
    await client.query("update games set slug='flip-sete' where module_id='flip7'");
    result = await readRanking(client, {category:'flip7s',period:'all',page:1,game:'flip-sete'});
    assert.deepEqual(result.items.map(x=>[x.userId,x.value]), [[ids[0],3],[ids[1],2]]);
    assert.deepEqual((await readRanking(client,{category:'flip7s',period:'all',page:1,game:'love-letter'})).items,[]);

    const actor = ids[0], hash = 'a'.repeat(64);
    await client.query("update users set role='admin' where id=$1", [actor]);
    await client.query("insert into sessions values ($1,$2,now() + interval '1 hour',now() + interval '1 hour')", [actor, hash]);
    const transactionPool = { connect: async () => ({
      query: (sql, args) => client.query(({begin:'savepoint match_validity',commit:'release savepoint match_validity',rollback:'rollback to savepoint match_validity'})[sql] ?? sql, args),
      release() {},
    }) };
    async function rankings() {
      const values = {};
      for (const category of ['wins','losers','flip7s']) {
        const { items } = await readRanking(client, {category,period:'month',page:1,game:'flip-sete'});
        values[category] = items.map(item => [item.userId,item.value]);
      }
      return values;
    }
    async function originalMatch() {
      return (await client.query(`select status, state, (select jsonb_agg(event order by version) from game_match_archive_frames where match_id=$1) as frames
        from game_match_archives where id=$1`, [finished])).rows[0];
    }
    const before = await rankings();
    const archiveBefore = await originalMatch();
    await assert.rejects(setMatchValidity(transactionPool, actor, hash, flip7Game, abandoned, false), {code:'NOT_FOUND'});
    await assert.rejects(setMatchValidity(transactionPool, actor, hash, flip7Game, casual, true), {code:'NOT_FOUND'});
    await assert.rejects(setMatchValidity(transactionPool, actor, hash, loveGame, finished, false), {code:'NOT_FOUND'});
    assert.deepEqual(await setMatchValidity(transactionPool, actor, hash, flip7Game, finished, false), {validForStats:false});
    await setMatchValidity(transactionPool, actor, hash, flip7Game, finished, false);
    assert.deepEqual(await rankings(), {wins:[],losers:[[ids[1],1],[ids[2],1]],flip7s:[[ids[0],1]]});
    assert.deepEqual(await originalMatch(), archiveBefore);
    await setMatchValidity(transactionPool, actor, hash, flip7Game, finished, true);
    assert.deepEqual(await rankings(), before);
    const audit = await client.query("select actor_id, target_id, action, details from admin_audit where target_id=$1 order by id", [finished]);
    assert.deepEqual(audit.rows, [
      {actor_id:actor,target_id:finished,action:'match.validity',details:{gameId:flip7Game,before:true,after:false}},
      {actor_id:actor,target_id:finished,action:'match.validity',details:{gameId:flip7Game,before:false,after:true}},
    ]);
    // Reconcile the same history across the three surfaces before and after invalidation.
    const spyfallGame = '93089d02-0b34-4b78-9d3e-f2679c190b72';
    const soloGame = '93089d02-0b34-4b78-9d3e-f2679c190b73';
    await client.query("insert into games values($1,'spyfall','spyfall'),($2,'solo','solo')", [spyfallGame,soloGame]);
    const spyfall = await archive(spyfallGame, {phase:'over',winners:[0,2],players:people.map(()=>({kind:'human'}))});
    await archive(soloGame, {phase:'over',winners:[1],players:[{kind:'human',points:25},{kind:'human',points:0},{kind:'human',points:12}]});
    await client.query('insert into game_test_archives select * from game_match_archives where id=$1', [spyfall]);
    const totals = async () => {
      const ranking = (await readRanking(client, {category:'wins',period:'all',page:1}, actor)).own;
      const activity = (await readProfileActivity(client, actor)).days.reduce(
        (acc, day) => ({games:acc.games+day.games,wins:acc.wins+day.wins}), {games:0,wins:0},
      );
      const {metrics} = await readAchievementMetrics(client, actor);
      assert.deepEqual(activity, {games:ranking.games,wins:ranking.value});
      assert.deepEqual(activity, {games:metrics.games,wins:metrics.wins});
      return activity;
    };
    assert.deepEqual(await totals(), {games:5,wins:4});
    assert.equal((await readRanking(client,{category:'losers',period:'all',page:1,game:'spyfall'},ids[1])).own.value,1);
    await setMatchValidity(transactionPool, actor, hash, spyfallGame, spyfall, false);
    assert.deepEqual(await totals(), {games:4,wins:3});
    await setMatchValidity(transactionPool, actor, hash, spyfallGame, spyfall, true);
    assert.deepEqual(await totals(), {games:5,wins:4});

    const scored = (winners, points, players = people.map(() => ({ kind: 'human' }))) =>
      ({ phase: 'over', winners, players, reveal: { points } });
    const olderSpyfall = await archive(spyfallGame, scored([0, 1], [4, 4, 0]), 'finished', true);
    await archive(spyfallGame, scored([2], [0, 0, 2]));
    await archive(spyfallGame, scored([0], [4, 0, 0], [{ kind: 'normal' }, { kind: 'human' }, { kind: 'human' }]));
    await client.query("update games set slug='infiltrados' where id=$1", [spyfallGame]);
    await client.query("insert into game_test_archives select * from game_match_archives where id=$1", [olderSpyfall]);
    const ranks = async category => {
      const { items, period } = await readRanking(client, { category, period: 'month', page: 1 });
      assert.equal(period, 'all');
      return items.map(item => [item.userId, item.value, item.position]);
    };
    assert.deepEqual(await ranks('spyfall-points'), [[ids[0],4,1],[ids[1],4,1],[ids[2],2,3]]);
    assert.deepEqual(await ranks('spyfall-wins'), [[ids[0],2,1],[ids[2],2,1],[ids[1],1,3]]);
    await setMatchValidity(transactionPool, actor, hash, spyfallGame, olderSpyfall, false);
    assert.deepEqual(await ranks('spyfall-points'), [[ids[2],2,1]]);
    assert.deepEqual(await ranks('spyfall-wins'), [[ids[2],2,1],[ids[0],1,2]]);
    await setMatchValidity(transactionPool, actor, hash, spyfallGame, olderSpyfall, true);
    assert.deepEqual(await ranks('spyfall-points'), [[ids[0],4,1],[ids[1],4,1],[ids[2],2,3]]);
    await client.query('delete from users');
    for(const category of ['wins','richest','losers','flip7s']) assert.deepEqual((await readRanking(client,{category,period:'all',page:1})).items,[]);
  } finally { await client.query('rollback'); client.release(); }
});
