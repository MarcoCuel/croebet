import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loveTableState } from '../features/games/love-letter/table-model.ts';
import { loveArtwork } from '../features/games/love-letter/artwork.ts';
import { access } from 'node:fs/promises';

const view = () => ({ round: 1, phase: 'playing', pending: false, turn: 0, deckCount: 12, legalActions: [{ type: 'play', card: 4 }], players: [
  { hand: [1,4], handCount: 2, discard: [] }, { hand: null, handCount: 1, discard: [4] },
] });
test('compra automática acrescenta a carta confirmada sem clique e preserva a primeira', () => {
  const v = view(); v.players[0].hand = [1]; v.players[0].handCount = 1; v.deckCount = 13;
  const initial = loveTableState(v);
  v.players[0].hand = [1,4]; v.players[0].handCount = 2; v.deckCount = 12;
  const drawn = loveTableState(v, initial);
  assert.equal(drawn.hands[0][0].id, initial.hands[0][0].id);
  assert.equal(drawn.motions[drawn.hands[0][0].id], undefined);
  assert.equal(drawn.hands[0][1].value, 4);
  assert.equal(drawn.motions[drawn.hands[0][1].id].kind, 'draw');
  assert.deepEqual(drawn.hands[1].map(c => c.value), [-1]);
});
test('frames públicos não herdam valores da mão ou da inspeção de um snapshot privado', () => {
  const privateView = view();
  privateView.inspection = { kind: 'priest', actor: 0, target: 1, controller: 0, cards: [{ seat: 1, value: 9 }] };
  const previous = loveTableState(privateView);
  const publicView = {
    ...privateView, players: privateView.players.map(player => ({ ...player, hand: null })),
    inspection: { ...privateView.inspection, cards: [{ seat: 1, value: null }] },
  };
  const current = loveTableState(publicView, previous);
  assert.ok(current.hands.flat().every(card => card.hidden && card.value === -1));
  assert.equal(current.staging[0].value, -1);
  assert.equal(current.staging[0].hidden, true);
});
test('descartes duplicados preservam identidade, ordem e transferência da mão sem roubar cartas de outro assento', () => {
  const v = view(); const initial = loveTableState(v);
  v.players[0] = { hand: [1], handCount: 1, discard: [4] };
  const played = loveTableState(v, initial);
  assert.equal(played.exposed[0].at(-1).id, initial.hands[0][1].id);
  assert.equal(played.exposed[1][0].id, initial.exposed[1][0].id);
  const next = loveTableState(v, played);
  assert.deepEqual(next.exposed, played.exposed);
  assert.equal(new Set(next.exposed.flat().map(c => c.id)).size, 2);
});
test('carta oculta revelada no descarte anima com a mesma identidade sem inferir valores privados', () => {
  const v = view(); const initial = loveTableState(v);
  v.players[1] = { hand: null, handCount: 0, discard: [4,9] };
  const next = loveTableState(v, initial);
  assert.equal(next.exposed[1].at(-1).id, initial.hands[1][0].id);
  assert.equal(next.exposed[1].at(-1).value, 9);
  assert.deepEqual(next.hands[1], []);
});
test('edições compartilham arquivos existentes e corrigem a numeração clássica por personagem', async () => {
  for (const artwork of Object.values(loveArtwork)) for (const asset of [artwork.back, ...Object.values(artwork.faces)]) await access(new URL(`../public${asset.src}`, import.meta.url));
  assert.equal(loveArtwork.classic.faces[7].src, loveArtwork.modern.faces[7].src);
  assert.equal(loveArtwork.classic.faces[7].valueOverride, undefined);
  assert.equal(loveArtwork.classic.faces[6], undefined);
  assert.equal(loveArtwork.modern.faces[0].src, '/games/love-letter/0.webp');
});


test('trocar de rodada distribui novas identidades em ordem, sem reutilizar movimentos antigos', () => {
  const v = view(); const first = loveTableState(v);
  v.round = 2;
  const next = loveTableState(v, first);
  assert.notEqual(next.hands[0][0].id, first.hands[0][0].id);
  assert.equal(next.motions[next.hands[0][0].id].kind, "deal");
  assert.equal(next.motions[next.hands[1][0].id].order, 1);
});


test('cartas jogadas ficam públicas junto ao dono, sem misturar com mão ativa ou descarte central', () => {
  const v = view(); const initial = loveTableState(v);
  v.players[1] = { hand: null, handCount: 0, discard: [4, 9] };
  const next = loveTableState(v, initial);
  assert.equal(next.exposed[1].at(-1).hidden, false);
  assert.equal(next.exposed[1].at(-1).id, initial.hands[1][0].id);
  assert.equal(next.hands[0].length, 2);
});


test('Rei troca identidades entre assentos e apaga o valor que ficou oculto ao observador', () => {
  const v = { ...view(), mode: 'modern', log: [], legalActions: [{ type: 'play', card: 7 }], players: [
    { name: 'Ana', hand: [2, 7], handCount: 2, discard: [] },
    { name: 'Beto', hand: null, handCount: 1, discard: [] },
  ] };
  const initial = loveTableState(v);
  v.players[0] = { name: 'Ana', hand: [9], handCount: 1, discard: [7] };
  v.log = ['Ana jogou 7 em Beto.'];
  const next = loveTableState(v, initial);
  assert.equal(next.hands[0][0].id, initial.hands[1][0].id);
  assert.equal(next.hands[1][0].id, initial.hands[0][0].id);
  assert.equal(next.hands[1][0].value, -1);
  assert.equal(next.hands[1][0].hidden, true);
  assert.equal(next.motions[next.hands[0][0].id].kind, 'swap');
});

test('Chanceler devolve as cartas excedentes ao baralho sem perder sua identidade visual', () => {
  const v = { ...view(), pending: true, log: [] };
  v.players[0] = { hand: [1, 4, 9], handCount: 3, discard: [] };
  const initial = loveTableState(v);
  v.pending = false; v.players[0] = { hand: [9], handCount: 1, discard: [] }; v.deckCount = 14;
  const next = loveTableState(v, initial);
  assert.equal(next.hands[0][0].id, initial.hands[0][2].id);
  for (const card of initial.hands[0].slice(0, 2)) {
    assert.equal(next.motions[card.id].kind, 'collect');
  }
});

test('cada devolução anima a carta clicada, inclusive com cartas iguais na mão', () => {
  const v = { ...view(), pending: true, deckCount: 0 };
  v.players[0] = { hand: [4, 4, 9], handCount: 3, discard: [6] };
  const initial = loveTableState(v);
  v.players[0] = { ...v.players[0], hand: [4, 9], handCount: 2 };
  v.deckCount = 1; v.returnSlot = 0;
  const first = loveTableState(v, initial);
  assert.equal(first.motions[initial.hands[0][0].id].kind, 'collect');
  assert.deepEqual(first.hands[0].map(card => card.id), initial.hands[0].slice(1).map(card => card.id));
  v.players[0] = { ...v.players[0], hand: [4], handCount: 1 };
  v.pending = false; v.turn = 1; v.returnSlot = 1;
  v.players[1].handCount = 2;
  const second = loveTableState(v, first);
  assert.equal(second.motions[first.hands[0][1].id].kind, 'collect');
  assert.equal(second.hands[0][0].id, first.hands[0][0].id);
  assert.equal(second.motions[second.hands[1][1].id].kind, 'draw');
});

test('a devolução pública anima apenas um verso mesmo se a compra seguinte deixar o baralho vazio', () => {
  const v = { ...view(), pending: true, deckCount: 0 };
  v.players[0] = { hand: null, handCount: 2, discard: [6] };
  const initial = loveTableState(v);
  v.players[0].handCount = 1; v.pending = false; v.turn = 1;
  v.players[1].handCount = 2;
  const next = loveTableState(v, initial);
  assert.equal(next.motions[initial.hands[0][1].id].kind, 'collect');
  assert.deepEqual(next.hands[0].map(card => card.value), [-1]);
});

for (const kind of ['priest','baron']) test(`${kind}: revelação temporária retira cartas da mão sem mudar posse e devolve os versos`, () => {
 const v = view();v.players[0].hand=[4];v.players[0].handCount=1;
 const initial=loveTableState(v);
 v.inspection={kind,actor:0,target:1,controller:0,cards:kind==='priest'?[{seat:1,value:9}]:[{seat:0,value:4},{seat:1,value:9}]};
 const showing=loveTableState(v,initial);
 assert.equal(showing.staging.at(-1).id,initial.hands[1][0].id);
 assert.equal(showing.staging.at(-1).value,9);
 assert.notEqual(showing.staging.at(-1).id, showing.exposed[1][0].id);
 assert.equal(showing.hands[1][0].value,-1);
 const again=loveTableState(v,showing);
 assert.equal(again.staging.at(-1).id,showing.staging.at(-1).id);
 const publicView={...v,inspection:{...v.inspection,cards:v.inspection.cards.map(c=>({...c,value:null}))}};
 assert.ok(loveTableState(publicView,undefined).staging.every(c=>c.hidden && c.value===-1));
 v.inspection=null;const returned=loveTableState(v,showing);
 assert.equal(returned.staging.length,0);
 assert.equal(returned.hands[1][0].id,initial.hands[1][0].id);
 assert.equal(returned.hands[1][0].hidden,true);
 assert.equal(returned.hands[1][0].value,-1);
});


test('cartas públicas usam a própria mão sem ocultar descartes ou alterar a posse', () => {
  const initial = loveTableState(view());
  assert.deepEqual(initial.exposed[1].map(card => [card.value, card.hidden]), [[4, false]]);
  assert.deepEqual(initial.hands[1].map(card => [card.value, card.hidden]), [[-1, true]]);
  const nextView = view();
  nextView.players[0].hand = [4]; nextView.players[0].handCount = 1;
  nextView.players[0].discard = [1];
  const next = loveTableState(nextView, initial);
  const displayed = [...next.exposed.flat(), ...next.hands.flat()];
  assert.deepEqual(next.exposed[0].map(card => card.value), [1]);
  assert.equal(next.exposed[0][0].id, initial.hands[0][0].id);
  assert.deepEqual(next.hands[0].map(card => card.value), [4]);
  assert.equal(new Set(displayed.map(card => card.id)).size, displayed.length);
});

for(const hand of [[4,4],[4,2]])test(`compra de ${hand[1]} mantém a identidade da carta 4 e anima apenas a nova`,()=>{
 const v=view();v.turn=1;v.players[0]={hand:[4],handCount:1,discard:[]};
 const before=loveTableState(v);
 v.turn=0;v.players[0]={hand,handCount:2,discard:[]};
 const next=loveTableState(v,before);
 assert.equal(next.hands[0][0].id,before.hands[0][0].id);
 assert.equal(next.motions[next.hands[0][0].id],undefined);
 assert.equal(next.motions[next.hands[0][1].id].kind,'draw');
 assert.equal(Object.values(next.motions).filter(m=>m.kind==='draw').length,1);
 assert.equal(Object.values(next.motions).some(m=>m.kind==='collect'),false);
});
