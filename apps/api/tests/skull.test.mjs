import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameDriver } from '../dist/modules/games/registry.js';
import { gameDefinitions, gameOptionsSchema } from '@croebet/shared';
const d = gameDriver('skull');
const create = (n=3, bot=false) => d.create({setup:Array.from({length:n},(_,i)=>({name:`P${i}`,kind:bot?'normal':'human'})),options:gameDefinitions.skull.defaults}, 'P0');
function act(s, key, seat=s.turn) {
 assert.equal(d.automatic({...s,deadline:0,turnSeconds:15}),null);
 const choice=d.projectFor(s,seat).choices.find(c=>c.key.split('@')[0]===key);
 assert.ok(choice, `${s.phase}: ${key}`);
 const action={type:'social-choice',game:'skull',seat,key:choice.key};
 assert.equal(d.authorize(s,seat,action),true);
 return d.apply(s,action);
}
function opening(cards=['flower','flower','flower']) {
 let s=create();s.turn=s.starter=0;
 for(const card of cards)s=act(s,`place:${card}`);
 return s;
}
function challenge(s,bid) {
 s=act(s,`bid:${bid}`);
 while(s.phase==='bidding')s=act(s,'pass');
 return s;
}
test('Skull: limites e opções não alteram os contratos dos outros jogos',()=>{
 for(const n of [2,7])assert.throws(()=>create(n));
 assert.deepEqual(gameOptionsSchema.parse({mode:'social',brutal:false}),{mode:'social',brutal:false});
 for(const n of [3,6])assert.equal(create(n).cards.length,n);
});
test('Skull: primeira colocação obrigatória, turno circular e privacidade',()=>{
 let s=create(6);const starter=s.turn;
 assert.equal(d.projectFor(s,starter).choices.some(c=>c.key.startsWith('bid:')),false);
 const stale=d.projectFor(s,starter).choices[0];
 for(let i=0;i<6;i++)s=act(s,'place:flower');
 assert.equal(s.phase,'placing');assert.equal(s.turn,starter);
 assert.equal(d.authorize(s,starter,{type:'social-choice',game:'skull',seat:starter,key:stale.key}),false);
 assert.deepEqual(d.project(s).skull.ownHand,[]);assert.deepEqual(d.project(s).skull.ownStack,[]);
 assert.equal(d.projectFor(s,starter).skull.ownHand.length,3);
 assert.equal(d.project(s).log.some(x=>x.includes('flor')),false);
 assert.equal(d.authorize(s,(starter+1)%6,{type:'social-choice',game:'skull',seat:starter,key:d.projectFor(s,starter).choices[0].key}),false);
 assert.deepEqual(d.eventAction({key:'place:skull'}),{type:'step'});
});
test('Skull: leilão não permite retorno de quem passou e o lance máximo encerra',()=>{
 let s=opening();s=act(s,'bid:1');s=act(s,'pass');s=act(s,'bid:2');
 assert.deepEqual(d.projectFor(s,1).choices,[]);s=act(s,'pass');
 assert.equal(s.phase,'revealing');assert.equal(s.turn,2);
 s=challenge(opening(),3);assert.equal(s.phase,'revealing');
 assert.throws(()=>act(s,'place:flower'));
});
test('Skull: próprios discos primeiro, topo obrigatório, liberdade nas pilhas adversárias',()=>{
 let s=opening(['skull','flower','flower']);s=act(s,'place:flower');s=act(s,'place:skull');s=act(s,'place:flower');s=challenge(s,4);
 assert.deepEqual(d.projectFor(s,0).choices.map(c=>c.key.split('@')[0]),['reveal:0']);
 s=act(s,'reveal:0');assert.equal(s.progress,1);assert.equal(s.autoRevealOwn,true);
 assert.deepEqual(d.projectFor(s,0).choices,[]);assert.equal(d.decision(s),null);
 assert.equal(d.project(s).heading,'Revelando a pilha de P0…');
 const auto=d.automatic(s);assert.deepEqual(auto,{type:'social-choice',game:'skull',seat:0,key:'auto-reveal'});
 assert.equal(d.authorize(s,0,auto),false);
 assert.equal(d.authorize(s,0,{type:'social-choice',game:'skull',seat:0,key:`reveal:0@${s.round}:${s.step}`}),false);
 assert.equal(d.authorize(s,0,{type:'social-choice',game:'skull',seat:0,key:`reveal:1@${s.round}:${s.step}`}),false);
 s=d.apply(s,auto);assert.equal(s.phase,'loss');assert.equal(s.autoRevealOwn,false);assert.equal(d.automatic(s),null);
 assert.deepEqual(s.revealed[0],['flower','skull']);
 const publicBefore=d.project(s);s=act(s,'lose:flower');assert.equal(s.cards[0].length,3);assert.equal(s.cards[0].includes('skull'),true);
 assert.deepEqual(d.project(s).skull.seats[0].revealed,publicBefore.skull.seats[0].revealed);
 assert.equal(d.project(s).log.at(-1),'P0 perdeu um disco secreto.');
 s=act(s,'next');assert.equal(s.turn,0);assert.equal(s.hands[0].length,3);assert.equal(s.autoRevealOwn,false);
});
test('Skull: sucesso, recolhimento e vitória no segundo desafio',()=>{
 let s=challenge(opening(),2);s=act(s,'reveal:0');
 assert.deepEqual(d.projectFor(s,0).choices.map(c=>c.key.split('@')[0]),['reveal:1','reveal:2']);
 s=act(s,'reveal:2');assert.equal(s.players[0].score,1);assert.equal(s.phase,'resolved');
 s=act(s,'next');assert.equal(s.turn,0);assert.ok(s.stacks.every(c=>!c.length));
 for(let i=0;i<3;i++)s=act(s,'place:flower');
 s=challenge(s,1);s=act(s,'reveal:0');assert.deepEqual(s.winners,[0]);assert.equal(s.phase,'over');
});
test('Skull: perda aleatória adversária elimina e transfere início ao dono da caveira',()=>{
 let s=opening(['flower','skull','flower']);s.cards[0]=['flower'];s.hands[0]=[];
 s=challenge(s,2);s=act(s,'reveal:0');s=act(s,'reveal:1');
 assert.equal(s.players[0].active,false);assert.equal(s.starter,1);assert.equal(s.cards[0].length,0);
 s=act(s,'next');assert.equal(s.turn,1);
});
test('Skull: autoeliminação permite ao eliminado escolher início; último sobrevivente vence',()=>{
 let s=opening(['skull','flower','flower']);s.cards[0]=['skull'];s.hands[0]=[];
 s=challenge(s,1);s=act(s,'reveal:0');s=act(s,'lose:skull');
 assert.equal(s.phase,'starter');assert.equal(s.players[0].active,false);
 assert.equal(d.projectFor(s,0).choices.length,2);
 s=act(s,'starter:2');s=act(s,'next');assert.equal(s.turn,2);
 s=opening(['flower','skull','flower']);s.players[2].active=false;s.cards[2]=[];s.hands[2]=[];s.stacks[2]=[];s.cards[0]=['flower'];s.hands[0]=[];
 s=challenge(s,2);s=act(s,'reveal:0');s=act(s,'reveal:1');assert.deepEqual(s.winners,[1]);
});
test('Skull: prazos legados são ignorados, sem automação humana nem configuração de tempo',()=>{
 const s=create(),legacy={...s,deadline:0,turnSeconds:15};
 const parsed=d.parse(legacy);
 assert.equal('deadline' in parsed,false);assert.equal('turnSeconds' in parsed,false);
 assert.equal(d.automatic(legacy),null);assert.equal(d.project(legacy).deadline,null);
 assert.throws(()=>d.apply(legacy,{type:'social-choice',game:'skull',seat:s.turn,key:'timeout'}));
 assert.deepEqual(gameDefinitions.skull.settings,[]);
 assert.deepEqual(gameOptionsSchema.parse({mode:'skull',turnSeconds:'15'}),{mode:'skull',brutal:false});
});
for(const n of [3,4,5,6])test(`Skull: ${n} bots terminam sem expor mãos`,()=>{
 let s=create(n,true);
 for(let i=0;i<3000&&!d.finished(s);i++){
  assert.deepEqual(d.project(s).skull.ownHand,[]);
  const action=d.automatic(s);assert.ok(action);s=d.apply(s,action);
 }
 assert.equal(d.finished(s),true);assert.equal(s.winners.length,1);
});

test('Skull: snapshot inválido, discos impossíveis e divergência de inventário são recusados',()=>{
 const s=create();assert.throws(()=>d.parse({...s,stacks:[]}));
 const bad=structuredClone(s);bad.cards[0]=['skull','skull'];assert.throws(()=>d.parse(bad));
 bad.cards[0]=['flower'];assert.throws(()=>d.parse(bad));
});
test('Skull: sem discos na mão, só é possível desafiar; toda a pilha própria é obrigatória',()=>{
 let s=opening();
 for(let n=0;n<9;n++)s=act(s,n<6?'place:flower':'place:skull');
 assert.equal(s.hands[0].length,0);assert.ok(d.projectFor(s,0).choices.every(c=>c.key.startsWith('bid:')));
 s=challenge(s,1);s=act(s,'reveal:0');assert.equal(s.phase,'loss');assert.equal(s.autoRevealOwn,false);assert.equal(d.automatic(s),null);
 let t=opening();t=act(t,'place:flower');t=act(t,'place:flower');t=act(t,'place:flower');
 t=challenge(t,1);t=act(t,'reveal:0');assert.equal(t.phase,'revealing');assert.equal(t.autoRevealOwn,true);
 const auto=d.automatic(t);assert.deepEqual(auto,{type:'social-choice',game:'skull',seat:0,key:'auto-reveal'});
 t=d.apply(t,auto);assert.equal(t.phase,'resolved');assert.equal(t.autoRevealOwn,false);assert.equal(t.players[0].score,1);
});

test('Skull: sequência automática da própria pilha não vaza discos fechados, para na caveira e aceita snapshots legados',()=>{
 const setup=(middle)=>{
  let s=opening(['flower','flower','flower']);
  s=act(s,`place:${middle}`);s=act(s,'place:flower');s=act(s,'place:flower');
  s=act(s,'place:flower');
  s=act(s,'bid:1');s=act(s,'pass');s=act(s,'bid:4');s=act(s,'pass');
  return s;
 };
 // Top flower with skull below vs top flower with flower below produce identical public projection and automation before the next step.
 let withSkull=setup('skull');
 let allFlowers=setup('flower');
 withSkull=act(withSkull,'reveal:0');
 allFlowers=act(allFlowers,'reveal:0');
 const skullView=d.project(withSkull),flowerView=d.project(allFlowers);
 assert.deepEqual(skullView.heading,flowerView.heading);
 assert.deepEqual(skullView.choices,flowerView.choices);
 assert.deepEqual(skullView.skull,flowerView.skull);
 assert.deepEqual(d.automatic(withSkull),{type:'social-choice',game:'skull',seat:0,key:'auto-reveal'});
 assert.deepEqual(d.automatic(allFlowers),{type:'social-choice',game:'skull',seat:0,key:'auto-reveal'});
 assert.equal(d.deferredAutomaticMs.minimumMs,600);
 assert.equal(d.deferredAutomaticMs.forState(withSkull),600);
 assert.equal(d.deferredAutomaticMs.forState(allFlowers),600);
 // Stops immediately on the middle skull, leaving the bottom flower unrevealed.
 withSkull=d.apply(withSkull,d.automatic(withSkull));
 assert.equal(withSkull.phase,'loss');assert.equal(withSkull.autoRevealOwn,false);
 assert.equal(d.deferredAutomaticMs.forState(withSkull),1200);
 assert.deepEqual(withSkull.stacks[0],['flower']);assert.deepEqual(withSkull.revealed[0],['flower','skull']);
 // All flowers finish own stack and hand control back to manual opponent reveals.
 allFlowers=d.apply(allFlowers,d.automatic(allFlowers));
 assert.equal(allFlowers.phase,'revealing');assert.equal(allFlowers.autoRevealOwn,true);
 allFlowers=d.apply(allFlowers,d.automatic(allFlowers));
 assert.equal(allFlowers.phase,'revealing');assert.equal(allFlowers.autoRevealOwn,false);assert.equal(d.automatic(allFlowers),null);
 assert.equal(d.deferredAutomaticMs.forState(allFlowers),1200);
 assert.deepEqual(d.projectFor(allFlowers,0).choices.map(c=>c.key.split('@')[0]),['reveal:1','reveal:2']);
 // Inconsistent autoRevealOwn snapshots are rejected; legacy snapshots default to false.
 assert.throws(()=>d.parse({...allFlowers,autoRevealOwn:true}));
 const legacy=structuredClone(allFlowers);delete legacy.autoRevealOwn;
 assert.equal(d.parse(legacy).autoRevealOwn,false);
});

test('Skull: projeção mantém o lance de cada pessoa após passar e limpa na nova rodada',()=>{
 let s=opening();s=act(s,'bid:1');s=act(s,'bid:2');s=act(s,'pass');s=act(s,'pass');
 const seats=d.project(s).skull.seats;
 assert.equal(seats[0].bid,1);assert.equal(seats[1].bid,2);assert.equal(seats[0].passed,true);
 s=act(s,'reveal:1');s=act(s,'reveal:0');s=act(s,'next');
 assert.ok(d.project(s).skull.seats.every(p=>p.bid===0&&!p.passed));
 const legacy=structuredClone(s);delete legacy.bids;assert.doesNotThrow(()=>d.parse(legacy));
});
