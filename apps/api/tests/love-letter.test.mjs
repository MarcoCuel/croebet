import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createLove,applyLove,projectLove,legalLove,automateLove,botLove} from '../dist/modules/games/love-letter/engine.js';
import {createMatchSchema} from '@croebet/shared';
import {loveDriver} from '../dist/modules/games/love-letter/driver.js';
import {execute} from '../dist/modules/matches/execution.js';
import {flip7Driver} from '../dist/modules/games/flip7/driver.js';
const setup=n=>Array.from({length:n},(_,i)=>({name:`P${i}`,kind:'human'}));
for(const [mode,total,max] of [['classic',16,4],['modern',21,6]]){
 test(`Love Letter ${mode}: preparação, cartas ocultas e permissões por destinatário`,()=>{
  const s=createLove(setup(max),mode),spectator=projectLove(s,null),self=projectLove(s,s.turn);
  assert.equal(s.deck.length+s.players.reduce((n,p)=>n+p.hand.length,0)+1,total);
  assert.ok(spectator.players.every(p=>p.hand===null));assert.deepEqual(spectator.legalActions,[]);
  assert.equal(self.players.filter(p=>p.hand!==null).length,1);assert.ok(self.legalActions.length);
  assert.equal('deck' in self,false);assert.equal('aside' in self,false);
  const next=structuredClone(s);next.players[s.turn].notes=['segredo'];assert.deepEqual(projectLove(next,(s.turn+1)%max).privateInfo,[]);
 });
 test(`Love Letter ${mode}: partidas completas de bots, ações legais e sem alterações na entrada`,()=>{
  for(let i=0;i<20;i++){const s=createLove(setup(2+i%(max-1)).map(p=>({...p,kind:'normal'})),mode),before=structuredClone(s),result=automateLove(s);assert.equal(result.phase,'over');assert.ok(result.winners.length>0);assert.deepEqual(s,before);assert.ok(result.players.every(p=>p.tokens>=0));}
 });
}
test('Love Letter: Condessa obrigatória, alvo protegido e Princesa',()=>{
 const s=createLove(setup(3),'classic');s.turn=0;s.players[0].hand=[8,7];assert.deepEqual(legalLove(s),[{type:'play',card:8}]);
 assert.throws(()=>applyLove(s,{type:'play',card:7,target:1}),/ILLEGAL_ACTION/);
 s.players[0].hand=[1,9];s.players[1].protected=true;assert.ok(legalLove(s).every(a=>a.target!==1));
 const next=applyLove(s,{type:'play',card:9});assert.ok(next.players[0].out);assert.equal(s.players[0].out,false);
});
test('Love Letter: Chanceler devolve uma carta por vez, da primeira à última posição do fundo',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[6,9];s.players[1].hand=[4];s.deck=[1,2,3,4];
 const pending=applyLove(s,{type:'play',card:6});
 assert.equal(pending.pending,true);assert.deepEqual(pending.players[0].hand,[9,3,4]);
 assert.deepEqual(legalLove(pending),[{type:'return',slot:0},{type:'return',slot:1},{type:'return',slot:2}]);
 const first=applyLove(pending,{type:'return',slot:2});
 assert.equal(first.pending,true);assert.equal(first.turn,0);
 assert.deepEqual(first.players[0].hand,[9,3]);assert.deepEqual(first.players[1].hand,[4]);assert.deepEqual(first.deck,[4,1,2]);
 assert.equal(first.history.at(-1).result,'pending');
 assert.equal(projectLove(first,0).returnSlot,2);
 for(const seat of [null,1]){
  const view=projectLove(first,seat);
  assert.equal(view.players[0].hand,null);assert.equal(view.players[0].handCount,2);
  assert.equal(view.returnSlot,undefined);assert.deepEqual(view.legalActions,[]);
 }
 const restored=loveDriver.parse(JSON.parse(JSON.stringify(first)));
 assert.deepEqual(legalLove(restored),[{type:'return',slot:0},{type:'return',slot:1}]);
 assert.throws(()=>applyLove(restored,{type:'return',slot:2}),/ILLEGAL_ACTION/);
 const done=applyLove(restored,{type:'return',slot:1});
 assert.equal(done.pending,false);assert.equal(done.history.at(-1).result,'returned');
 assert.deepEqual(done.players[0].hand,[9]);assert.equal(done.turn,1);
 assert.deepEqual(done.players[1].hand,[4,2]);assert.deepEqual(done.deck,[3,4,1]);
 assert.equal(projectLove(done,0).returnSlot,1);assert.equal(projectLove(done,1).returnSlot,undefined);
});
test('Love Letter: Chanceler compra e devolve uma carta quando resta uma e não tem efeito com o baralho vazio',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[6,9];s.players[1].hand=[4];s.deck=[1];
 const pending=applyLove(s,{type:'play',card:6});
 assert.deepEqual(pending.players[0].hand,[9,1]);assert.deepEqual(pending.deck,[]);
 const done=applyLove(pending,{type:'return',slot:1});
 assert.equal(done.pending,false);assert.equal(done.turn,1);
 assert.deepEqual(done.players[0].hand,[9]);assert.deepEqual(done.players[1].hand,[4,1]);
 s.deck=[];
 const empty=applyLove(s,{type:'play',card:6});
 assert.equal(empty.pending,false);assert.deepEqual(empty.players[0].hand,[9]);assert.equal(empty.phase,'summary');
});
test('Love Letter: empate do Clássico considera descartes, Moderno divide vitória e premia Espiã sobrevivente',()=>{
 for(const mode of ['classic','modern']){const s=createLove(setup(3),mode);s.turn=0;s.deck=[];s.players[0].hand=[4,5];s.players[1].hand=[5];s.players[2].hand=[2];s.players[1].discard=[0];s.players[0].discard=[3];const next=applyLove(s,{type:'play',card:4});assert.equal(next.phase,'summary');assert.deepEqual(next.winners,mode==='classic'?[0]:[0,1]);assert.equal(next.players[1].tokens,mode==='classic'?0:2);}
});
test('Flip 7: driver de teste permite apenas bots explicitamente; motor usual preserva autenticação',()=>{
 const bots=setup(2).map(p=>({...p,kind:'normal'}));const s=flip7Driver.create({setup:bots,options:{mode:'classic',brutal:false},onlyBots:true},'Admin');assert.ok(s.players.every(p=>p.kind==='normal'));assert.equal(flip7Driver.create({setup:bots,options:{mode:'classic',brutal:false}},'Admin').players[0].name,'Admin');
});
test('contrato diferencia teste e mantém compatibilidade das criações normais',()=>{
 const input={requestId:'11111111-1111-4111-8111-111111111111',game:'flip7',capacity:2,options:{mode:'classic',brutal:false}};
 assert.equal(createMatchSchema.parse(input).development,false);
 assert.equal(createMatchSchema.parse({...input,game:'love-letter',options:{mode:'modern',brutal:false},development:true}).development,true);
 assert.throws(()=>createLove(setup(5),'classic'));assert.throws(()=>createLove(setup(7),'modern'));
 assert.ok(botLove(createLove(setup(2),'modern')));
});

test('Padre aguarda confirmação, preserva snapshot privado e não avança compras',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[2,9];s.players[1].hand=[4];s.deck=[1,2,3];
 const result=execute(loveDriver,s,1,{type:'play',card:2,target:1}),paused=result.state;
 assert.equal(paused.turn,0);assert.equal(paused.inspection.kind,'priest');assert.deepEqual(paused.deck,s.deck);
 assert.deepEqual(legalLove(paused),[{type:'continue'}]);assert.equal(loveDriver.automatic(paused),null);
 assert.deepEqual(loveDriver.decision(paused),{seat:0,key:'1:0:inspection'});
 assert.equal(projectLove(paused,0).inspection.cards[0].value,4);
 for(const seat of [null,1,2]){
  const view=projectLove(paused,seat);assert.ok(view.inspection.cards.every(c=>c.value===null));assert.deepEqual(view.legalActions,[]);
 }
 assert.ok(result.frames.every(f=>f.state.inspection.cards.every(c=>c.value===null)));
 assert.throws(()=>applyLove(paused,{type:'play',card:9}),/ILLEGAL_ACTION/);
 const restored=loveDriver.parse(JSON.parse(JSON.stringify(paused)));
 assert.equal(restored.inspection.cards[0].value,4);
 const done=applyLove(restored,{type:'continue'});
 assert.equal(done.inspection,null);assert.equal(done.turn,1);assert.deepEqual(done.players[1].hand,[4,3]);
 assert.throws(()=>applyLove(done,{type:'continue'}),/ILLEGAL_ACTION/);
 const replaced=loveDriver.replace(paused,0);
 assert.deepEqual(loveDriver.automatic(replaced),{type:'continue'});
});
for(const [own,other,loser] of [[8,4,1],[4,8,0],[4,4,null]])test(`Barão compara ${own} com ${other} e só resolve ao continuar`,()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[3,own];s.players[1].hand=[other];s.deck=[1,2,3];
 const paused=applyLove(s,{type:'play',card:3,target:1});
 assert.ok(paused.players.every(p=>!p.out));assert.equal(paused.turn,0);
 for(const seat of [0,1])assert.deepEqual(projectLove(paused,seat).inspection.cards.map(c=>c.value),[own,other]);
 for(const seat of [null,2])assert.ok(projectLove(paused,seat).inspection.cards.every(c=>c.value===null));
 assert.deepEqual(projectLove(paused,1).legalActions,[]);
 const done=applyLove(paused,{type:'continue'});
 assert.equal(done.inspection,null);
 assert.deepEqual(done.players.flatMap((p,i)=>p.out?[i]:[]),loser===null?[]:[loser]);
});
test('Barão de bot permite ao alvo humano observar e confirmar; bots sozinhos continuam automaticamente',()=>{
 const s=createLove(setup(3).map(p=>({...p,kind:'normal'})),'modern');s.turn=0;s.players[0].hand=[3,8];s.players[1].hand=[4];s.players[1].kind='human';
 const paused=applyLove(s,{type:'play',card:3,target:1});
 assert.equal(loveDriver.decision(paused).seat,1);assert.equal(loveDriver.automatic(paused),null);
 assert.deepEqual(projectLove(paused,1).legalActions,[{type:'continue'}]);assert.deepEqual(projectLove(paused,0).legalActions,[]);
 const bots=loveDriver.replace(paused,1);assert.deepEqual(loveDriver.automatic(bots),{type:'continue'});
});
test('snapshots anteriores continuam válidos sem inspeção',()=>{
 const s=createLove(setup(2),'classic');delete s.inspection;
 assert.equal(loveDriver.parse(s).inspection,null);
});

for(const [mode,princess] of [['classic',9],['modern',9]]) {
 test(`Princesa elimina imediatamente e descarta a mão restante em ${mode}`,()=>{
  const s=createLove(setup(3),mode);s.turn=0;s.players[0].hand=[princess,3];
  const next=applyLove(s,{type:'play',card:princess});
  assert.equal(next.players[0].out,true);
  assert.deepEqual(next.players[0].hand,[]);
  assert.deepEqual(next.players[0].discard,[princess,3]);
  assert.ok(next.log.includes('P0 saiu da rodada.'));
  assert.equal(next.log.some(line=>line.startsWith('P0 jogou 3')),false);
 });
 test(`bot preserva Princesa e joga Barão quando tem alternativa em ${mode}`,()=>{
  const s=createLove(setup(3),mode);s.turn=0;s.players[0].hand=[princess,3];
  for(let i=0;i<30;i++){
   const action=botLove(s);
   assert.equal(action.type,'play');assert.equal(action.card,3);
   assert.ok(legalLove(s).some(legal=>JSON.stringify(legal)===JSON.stringify(action)));
  }
 });
}

test('inspeção usa prazo absoluto de 30s e aceita snapshots anteriores sem prazo',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[2,9];s.players[1].hand=[3];
 const before=Date.now(),pending=applyLove(s,{type:'play',card:2,target:1});
 assert.ok(pending.inspection.deadline>=before+30000);
 assert.ok(pending.inspection.deadline<=Date.now()+30000);
 assert.equal(loveDriver.timedAutomatic.action(pending,60000),null);
 pending.inspection.deadline=Date.now()-1;
 assert.deepEqual(loveDriver.timedAutomatic.action(pending,1000),{type:'continue'});
 delete pending.inspection.deadline;
 assert.equal(loveDriver.timedAutomatic.action(pending,29999),null);
 assert.deepEqual(loveDriver.timedAutomatic.action(pending,30000),{type:'continue'});
});

test('Love Letter: histórico agrupa acerto/erro do Guarda e descarte do Príncipe sem alterar a entrada',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[1,9];s.players[1].hand=[5];s.deck=[2,3,4];
 const before=structuredClone(s);
 const hit=applyLove(s,{type:'play',card:1,target:1,guess:5});
 assert.deepEqual(s,before);
 assert.deepEqual(hit.history.at(-1),{type:'play',round:1,actor:0,card:1,target:1,guess:5,result:'eliminated',eliminated:1});
 const miss=applyLove(s,{type:'play',card:1,target:1,guess:8});assert.equal(miss.history.at(-1).result,'miss');
 s.players[0].hand=[5,9];s.players[1].hand=[4];
 const replaced=applyLove(s,{type:'play',card:5,target:1});
 assert.equal(replaced.history.at(-1).discarded,4);assert.equal(replaced.history.at(-1).result,'replaced');
 assert.equal('drawn' in projectLove(replaced,null).history.at(-1),false);
 s.players[1].hand=[9];const eliminated=applyLove(s,{type:'play',card:5,target:1});
 assert.equal(eliminated.history.at(-1).eliminated,1);assert.equal(eliminated.history.at(-1).discarded,9);
 for(const result of [hit,miss,replaced,eliminated])assert.deepEqual(result.history,JSON.parse(JSON.stringify(result.history)));
});

test('Love Letter: histórico do Barão só resolve após confirmação e não inclui mãos privadas',()=>{
 for(const targetCard of [4,8]){
  const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[3,8];s.players[1].hand=[targetCard];s.deck=[1,2,5];
  const pending=applyLove(s,{type:'play',card:3,target:1});assert.equal(pending.history.at(-1).result,'pending');
  const done=applyLove(pending,{type:'continue'});const event=done.history.at(-1);
  assert.equal(event.result,targetCard===8?'tied':'compared');assert.equal(event.eliminated,targetCard===8?undefined:1);
  assert.deepEqual(projectLove(done,null).history,projectLove(done,0).history);
  assert.deepEqual(Object.keys(event).sort(),['actor','card','result','round','target','type',...(targetCard===8?[]:['eliminated'])].sort());
  assert.equal(pending.history.at(-1).result,'pending');
 }
});

test('Love Letter: histórico não registra carta inspecionada nem escolhas do Chanceler',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.players[0].hand=[2,9];s.players[1].hand=[8];s.deck=[1,3,4];
 const inspected=applyLove(s,{type:'play',card:2,target:1});
 assert.equal(inspected.history.at(-1).result,'inspected');assert.equal(JSON.stringify(projectLove(inspected,null).history).includes('8'),false);
 s.players[0].hand=[6,9];const pending=applyLove(s,{type:'play',card:6});
 const first=applyLove(pending,{type:'return',slot:2});
 const done=applyLove(first,{type:'return',slot:1});
 assert.equal(done.history.at(-1).result,'returned');
 assert.equal(JSON.stringify(projectLove(done,null).history).includes('9'),false);
});

test('Love Letter: resumo preserva vencedores da rodada, bônus da Espiã, placar e vencedores da partida',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.deck=[];
 s.players[0].hand=[4,5];s.players[1].hand=[5];s.players[2].hand=[2];s.players[1].discard=[0];s.players[1].tokens=4;
 const done=applyLove(s,{type:'play',card:4});const summary=done.history.at(-1);
 assert.deepEqual(summary.winnerCards,[{seat:0,value:5},{seat:1,value:5}]);
 assert.equal(summary.type,'summary');assert.equal(summary.reason,'shared');assert.deepEqual(summary.winners,[0,1]);assert.deepEqual(summary.matchWinners,[1]);
 assert.deepEqual(summary.awards[1],{seat:1,tokens:6,gained:2,spy:true});
});

test('Love Letter: snapshots sem histórico continuam jogáveis sem reconstruir eventos antigos',()=>{
 const s=createLove(setup(3),'classic');delete s.history;
 const restored=loveDriver.parse(JSON.parse(JSON.stringify(s)));assert.deepEqual(restored.history,[]);
 const done=applyLove(restored,legalLove(restored)[0]);assert.ok(done.history.some(e=>e.type==='play'));
});


test('Love Letter: carta vencedora só entra no histórico ao encerrar e permanece após a próxima rodada',()=>{
 const s=createLove(setup(3),'modern');s.turn=0;s.deck=[];
 s.players[0].hand=[4,9];s.players[1].hand=[5];s.players[2].hand=[2];
 assert.ok(projectLove(s,null).history.every(event=>event.type!=='summary'));
 const done=applyLove(s,{type:'play',card:4});
 const expected=[{seat:0,value:9}];
 assert.deepEqual(projectLove(done,null).history.at(-1).winnerCards,expected);
 const next=applyLove(done,{type:'next'});
 assert.deepEqual(next.history.find(event=>event.type==='summary').winnerCards,expected);
 assert.ok(projectLove(next,null).players.every(player=>player.hand===null));
});

test('Clássico mantém os números das artes e só permite palpites presentes no baralho',()=>{
 const s=createLove(setup(4),'classic');
 const cards=[...s.deck,s.aside,...s.removed,...s.players.flatMap(p=>p.hand)];
 assert.deepEqual([...new Set(cards)].sort((a,b)=>a-b),[1,2,3,4,5,7,8,9]);
 assert.equal(cards.filter(c=>c===1).length,5);
 s.turn=0;s.players[0].hand=[1,9];
 assert.deepEqual([...new Set(legalLove(s).filter(a=>a.card===1).map(a=>a.guess))],[2,3,4,5,7,8,9]);
});
test('snapshot clássico anterior é convertido sem alterar a entrada e sem conversão repetida',()=>{
 const s=createLove(setup(3),'classic');delete s.numbering;
 s.deck=s.deck.map(v=>v>=7?v-1:v);s.aside=s.aside>=7?s.aside-1:s.aside;
 for(const p of s.players)p.hand=p.hand.map(v=>v>=7?v-1:v);
 s.players[0].hand=[6,8];s.players[1].discard=[7];s.deck=[1,2,3];
 const before=structuredClone(s),loaded=loveDriver.parse(s);
 assert.deepEqual(s,before);assert.deepEqual(loaded.players[0].hand,[7,9]);
 assert.deepEqual(loaded.players[1].discard,[8]);assert.deepEqual(loveDriver.parse(loaded),loaded);
});
