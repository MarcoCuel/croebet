import test from 'node:test';
import assert from 'node:assert/strict';
import { retainLoveHand } from '../features/games/love-letter/presentation-frames.ts';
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
