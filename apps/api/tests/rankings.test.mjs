import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankingQuerySchema } from '@croebet/shared';
import { readRanking } from '../dist/modules/rankings/service.js';

test('ranking valida categorias, períodos, paginação e jogo do catálogo', () => {
  assert.deepEqual(rankingQuerySchema.parse({}),{category:'wins',period:'month',page:1});
  assert.equal(rankingQuerySchema.parse({game:'flip7'}).game,'flip7');
  assert.equal(rankingQuerySchema.parse({category:'flip7s',game:'flip7'}).category,'flip7s');
  assert.equal(rankingQuerySchema.parse({limit:'100'}).limit,100);
  for (const input of [{category:'sql'},{period:'week'},{page:-1},{page:10001},{page:1.5},{limit:0},{limit:101},{limit:1.5},{game:'Flip 7'},{game:''},{game:'a/b'}]) assert.equal(rankingQuerySchema.safeParse(input).success,false);
});
test('ranking mantém a própria posição fora da página e não confunde falha com vazio', async () => {
  const id='93089d02-0b34-4b78-9d3e-f2679c190b5b';
  const row={userId:id,username:'Tonho',displayName:'Tonho',avatar_key:null,position:'24',ordering:'24',value:'30',games:'0'};
  const result=await readRanking({query:async()=>({rows:[row]})},{category:'richest',period:'month',page:1},id);
  assert.equal(result.period,'all'); assert.deepEqual(result.items,[]); assert.equal(result.own.position,24); assert.equal(result.hasMore,false);
  await assert.rejects(readRanking({query:async()=>{throw Error('offline')}},{category:'wins',period:'month',page:1}),/offline/);
});

test('ranking do lobby retorna até 100 contas e preserva a posição do visitante fora da lista', async () => {
  const rows=Array.from({length:105},(_,index)=>({
    userId:`93089d02-0b34-4b78-9d3e-${String(index).padStart(12,'0')}`,
    username:`Player${index}`,displayName:`Jogador ${index}`,avatar_key:null,
    position:index+1,ordering:index+1,value:105-index,games:105,
  }));
  const viewer=rows[104];
  const result=await readRanking({query:async (_sql,params)=>{
    assert.deepEqual(params,['all',0,viewer.userId,101,'flip7']);
    return {rows:[...rows.slice(0,101),viewer]};
  }},{category:'flip7s',period:'all',page:1,limit:100,game:'flip7'},viewer.userId);
  assert.equal(result.items.length,100);
  assert.equal(result.items.at(-1).position,100);
  assert.equal(result.hasMore,true);
  assert.equal(result.own.position,105);
});

test('os dois rankings do Spyfall são gerais e usam apenas o arquivo oficial do jogo', async () => {
  for (const category of ['spyfall-points', 'spyfall-wins']) {
    const query = rankingQuerySchema.parse({category,period:'month'});
    const result = await readRanking({query:async (sql, params) => {
      assert.equal(params[0], 'all');
      assert.match(sql, /module_id='spyfall'/);
      assert.match(sql, /a\.valid_for_stats/);
      assert.match(sql, /seat\.player->>'kind'='human'/);
      assert.doesNotMatch(sql, /game_test_archives/);
      if (category === 'spyfall-points') assert.match(sql, /sum\(coalesce\(\(a.state->'reveal'->'points'/);
      else assert.match(sql, /count\(\*\) filter \(where outcome\.won is true\)/);
      return {rows:[]};
    }}, query);
    assert.equal(result.period, 'all');
  }
});
