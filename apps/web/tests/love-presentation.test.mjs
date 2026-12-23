import test from 'node:test';
import assert from 'node:assert/strict';
import { retainLoveHand, revealConfirmedLoveHand } from '../features/games/love-letter/presentation-frames.ts';
const view = () => ({mode:'modern',round:1,players:[{hand:[1,4],handCount:2,discard:[],out:false},{hand:null,handCount:1,discard:[],out:false}]});
test('frames públicos preservam apenas cartas locais já autorizadas',()=>{
 const old=view(); const frame=structuredClone(old);frame.players[0]={...frame.players[0],hand:null,handCount:1,discard:[1]};
 const shown=retainLoveHand(old,frame);
 assert.deepEqual(shown.players[0].hand,[4]);assert.equal(shown.players[1].hand,null);
 assert.equal(frame.players[0].hand,null);
});
test('compra, Rei e nova rodada não reutilizam uma mão anterior',()=>{
 const old=view();
 for(const change of [frame=>frame.players[0].handCount=3,frame=>frame.players[1].discard=[7],frame=>frame.round=2]){
 const frame=structuredClone(old);frame.players[0].hand=null;change(frame);
 assert.equal(retainLoveHand(old,frame).players[0].hand,null);
 }
});

test('nova rodada mostra a primeira carta confirmada antes do turno sem mostrar a compra posterior',()=>{
 const frame={...view(),phase:'playing',round:2,pending:false};frame.players[0].hand=null;frame.players[0].handCount=1;
 const confirmed=structuredClone(frame);confirmed.players[0].hand=[4,2];confirmed.players[0].handCount=2;
 const shown=revealConfirmedLoveHand(frame,confirmed);
 assert.deepEqual(shown.players[0].hand,[4]);assert.equal(shown.players[1].hand,null);
 assert.equal(frame.players[0].hand,null);
});
test('nova rodada não restaura mão após troca, descarte, Chanceler ou a partir de resumo público',()=>{
 for(const change of [s=>s.round++,s=>s.players[0].discard.push(5),s=>s.players[1].discard.push(7),s=>{ s.pending=true;s.turn=0; },s=>s.phase='summary']){
 const frame={...view(),phase:'playing',pending:false};frame.players[0].hand=null;frame.players[0].handCount=1;
 const confirmed=structuredClone(frame);confirmed.players[0].hand=[4,2];confirmed.players[0].handCount=2;change(confirmed);
 assert.equal(revealConfirmedLoveHand(frame,confirmed).players[0].hand,null);
 }
});

test('uma troca pelo Rei entre adversários preserva a carta local',()=>{
 const old=view();
 const frame=structuredClone(old);
 frame.players.push({hand:null,handCount:1,discard:[],out:false});
 old.players.push(structuredClone(frame.players[2]));
 frame.players[0].hand=null;
 frame.players[1].discard=[7];
 frame.history=[{type:'play',actor:1,target:2,card:7,result:'swapped'}];
 assert.deepEqual(retainLoveHand(old,frame).players[0].hand,[1,4]);
 frame.history[0].target=0;
 assert.equal(retainLoveHand(old,frame).players[0].hand,null);
});

test('Chanceler de um adversário não esconde a carta local confirmada',()=>{
 const frame={...view(),phase:'playing',pending:true,turn:1};
 frame.players[0]={...frame.players[0],hand:null,handCount:1};
 const confirmed=structuredClone(frame);
 confirmed.players[0].hand=[4];
 assert.deepEqual(revealConfirmedLoveHand(frame,confirmed).players[0].hand,[4]);
});
