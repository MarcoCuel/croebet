import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soloViewSchema,tableVisualSettingsSchema } from '@croebet/shared';
import { compareSoloHandCards, soloTableState } from '../features/games/solo/table-model.ts';
import { soloCardArtwork } from '../features/games/solo/artwork.ts';
import { parseSettings,defaultSettings } from '../three/table/model.ts';
const card=(id,number=5,color='red')=>({id,kind:'number',number,color});
function view(){return soloViewSchema.parse({game:'solo',mode:'single',round:1,turn:0,direction:1,phase:'playing',activeColor:'red',deckCount:90,discard:[card('top')],penalty:0,penaltyKind:null,pendingCall:null,drawn:false,winners:[],log:['Rodada 1.'],players:[{name:'A',kind:'human',hand:[card('a'),card('b',2,'blue')],handCount:2,points:0},{name:'B',kind:'normal',hand:null,handCount:3,points:0}],legalActions:[]});}
test('Solo preserva cartas na mão/descarte e mantém oponente oculto durante compras',()=>{
 const before=view(),initial=soloTableState(before);const after=structuredClone(before);after.players[0].hand=after.players[0].hand.slice(1);after.players[0].handCount=1;after.discard.push(card('a'));after.log.push('A jogou 5 vermelho.');after.move={kind:'play',seat:0};
 const played=soloTableState(after,initial);assert.equal(played.discard.at(-1).id,initial.hands[0][0].id);assert.equal(played.hands[0][0].id,initial.hands[0][1].id);assert.ok(played.hands[1].every(c=>c.hidden && c.card===undefined));
 assert.deepEqual(played.discard.at(-1).card,card('a'));
 const drawn=structuredClone(after);drawn.players[1].handCount++;drawn.log.push('B comprou uma carta.');drawn.move={kind:'draw',seat:1};const next=soloTableState(drawn,played);assert.equal(next.hands[1].length,4);assert.ok(next.hands[1].every(c=>c.hidden));assert.equal(next.motions[next.hands[1].at(-1).id].kind,'draw');
});
test('troca de mãos anima o assento de origem sem revelar a mão entregue ao adversário',()=>{
 const before=view(),initial=soloTableState(before),after=structuredClone(before);after.move={kind:'swap',seat:0,target:1};after.log.push('A trocou com B.');after.players[0].hand=[card('c',7),card('d',8),card('e',9)];after.players[0].handCount=3;after.players[1].handCount=2;
 const next=soloTableState(after,initial);assert.deepEqual(next.hands[0].map(c=>c.id),initial.hands[1].map(c=>c.id));assert.deepEqual(next.hands[1].map(c=>c.id),initial.hands[0].map(c=>c.id));assert.ok(next.hands[1].every(c=>c.hidden && c.card===undefined));assert.ok(Object.values(next.motions).every(m=>m.kind==='swap'));
});
test('cores de fundo e número são independentes e presets antigos continuam seguindo o tema',()=>{
 const red=soloCardArtwork(card('r')),blue=soloCardArtwork(card('b',5,'blue')),yellow=soloCardArtwork(card('y',5,'yellow'));
 assert.notEqual(red.backgroundColor,blue.backgroundColor);assert.equal(red.color,blue.color);assert.notEqual(yellow.color,red.color);
 const old={...defaultSettings};delete old.numberCardBackground;assert.equal(parseSettings(old).numberCardBackground,null);
 const custom=tableVisualSettingsSchema.parse({numberCardColor:'#112233',numberCardBackground:'#ddeeff'});assert.equal(custom.numberCardColor,'#112233');assert.equal(custom.numberCardBackground,'#ddeeff');
 assert.equal(tableVisualSettingsSchema.safeParse({numberCardBackground:'red'}).success,false);
});

test('rodízio desloca as mãos no sentido confirmado e reserva a identidade da carta jogada', () => {
  const before = view();
  before.players.push({ name: 'C', kind: 'normal', hand: null, handCount: 4, points: 0 });
  const initial = soloTableState(before);
  const after = structuredClone(before);
  after.direction = -1;
  after.move = { kind: 'rotate', seat: 1 };
  after.log.push('B jogou Rodízio.');
  after.discard.push({ id: 'public-rotate', kind: 'rotate', color: null, number: null });
  after.players[0].hand = [card('received-1'), card('received-2')];
  after.players[1].handCount = 4;
  after.players[2].handCount = 2;
  const table = soloTableState(after, initial);
  assert.equal(table.discard.at(-1).id, initial.hands[1].at(-1).id);
  assert.deepEqual(table.hands[0].map(c => c.id), initial.hands[1].slice(0, 2).map(c => c.id));
  assert.deepEqual(table.hands[1].map(c => c.id), initial.hands[2].map(c => c.id));
  assert.deepEqual(table.hands[2].map(c => c.id), initial.hands[0].map(c => c.id));
  assert.ok(table.hands.slice(1).flat().every(c => c.hidden && !c.card));
  assert.equal(new Set([...table.hands.flat(), ...table.discard].map(c => c.id)).size, 10);
});

test('mão local ordena por cor, valor e coringas sem mudar a ordem do estado', () => {
 const hand = [
  card('azul', 1, 'blue'),
  { id: 'coringa', kind: 'wild', number: null, color: null },
  card('vermelho-alto', 9),
  card('roxo', 1, 'yellow'),
  { id: 'pular', kind: 'skip', number: null, color: 'red' },
  card('vermelho-baixo', 2),
  card('verde', 1, 'green'),
 ].map(card => ({ id: card.id, card }));
 const sorted = hand.toSorted(compareSoloHandCards);
 assert.deepEqual(sorted.map(card => card.id), ['vermelho-baixo', 'vermelho-alto', 'pular', 'roxo', 'verde', 'azul', 'coringa']);
 assert.equal(hand[0].id, 'azul');
});

test('compra com reposição preserva o topo e anima cartas recicladas a partir do baralho', () => {
 const before = view();
 const recycled = card('recycled');
 before.discard.unshift(recycled);
 before.deckCount = 0;
 const initial = soloTableState(before);
 const after = structuredClone(before);
 after.discard = [before.discard.at(-1), card('a')];
 after.players[0].hand = [card('b', 2, 'blue'), recycled];
 after.move = { kind: 'play', seat: 0 };
 after.log.push('A esqueceu Solo e comprou duas cartas.', 'A jogou 5 vermelho.');
 const next = soloTableState(after, initial);
 assert.equal(next.discard[0].id, initial.discard.at(-1).id);
 assert.equal(next.motions.shuffle.kind, 'shuffle');
 assert.equal(next.motions[next.mapping.a].kind, 'discard');
 assert.deepEqual(next.motions[next.mapping.recycled], { kind: 'draw', seat: 0, order: 0 });
});

test('penalidade no mesmo passo da troca identifica a mão de origem para entrar no grupo', () => {
 const before = view();
 const initial = soloTableState(before);
 const after = structuredClone(before);
 after.players[0].hand = [card('received1'), card('received2'), card('received3')];
 after.players[0].handCount = 3;
 after.players[1].handCount = 3;
 after.discard.push(card('a'));
 after.move = { kind: 'swap', seat: 0, target: 1 };
 after.log.push('A esqueceu Solo e comprou duas cartas.', 'A trocou a mão.');
 const next = soloTableState(after, initial);
 assert.equal(next.discard.at(-1).id, initial.hands[0][0].id);
 assert.deepEqual(next.hands[1].map(({ id }) => next.motions[id].kind), ['swap', 'draw', 'draw']);
 assert.deepEqual(next.motions[next.hands[1][1].id], { kind: 'draw', seat: 1, order: 0, from: 0 });
 assert.deepEqual(next.hands[0].map(({ id }) => next.motions[id].order), [0, 0, 0]);
});

test('revelação do placar mantém as identidades e não simula compras', () => {
 const before = view();
 const initial = soloTableState(before);
 const after = structuredClone(before);
 after.phase = 'summary';
 after.players[1].hand = [card('public1'), card('public2'), card('public3')];
 after.move = { kind: 'pass', seat: 1 };
 after.log.push('Rodada vencida por A.');
 const next = soloTableState(after, initial);
 assert.deepEqual(next.hands[1].map(({ id }) => id), initial.hands[1].map(({ id }) => id));
 assert.deepEqual(next.motions, {});
});

test('distribuição de 2 e 10 vagas segue a ordem da vez e abre só o topo do descarte', () => {
 for (const count of [2, 10]) {
  const before = view();
  const after = structuredClone(before);
  after.round++;
  after.turn = count - 1;
  after.move = { kind: 'deal', seat: after.turn };
  after.discard = [card('under'), card('new-top')];
  after.players = Array.from({ length: count }, (_, index) => ({
   name: String(index), kind: 'normal', hand: null, handCount: 8, points: 0,
  }));
  const next = soloTableState(after, soloTableState(before));
  assert.equal(next.motions[next.hands[after.turn][0].id].order, 0);
  assert.equal(next.motions[next.hands[0][0].id].order, 1);
  assert.equal(next.motions[next.hands[count - 2][7].id].order, count * 8 - 1);
  assert.equal(next.motions['new-top'].order, count * 8);
  assert.equal(next.motions.under, undefined);
 }
});
