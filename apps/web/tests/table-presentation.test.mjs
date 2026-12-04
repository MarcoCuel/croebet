import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presentedHands, defaultSettings } from '../three/table/model.ts';
import { routeProgress } from '../three/table/motion.ts';
import { stagingTargets } from '../three/table/areas.ts';
import { resolveTableLayout, adaptiveHandWindow } from '../three/table/adaptive-layout.ts';
import { handPlacements } from '../three/table/layout.ts';
import { poseBounds } from '../three/table/pile-transform.ts';
import { laboratoryReducer, initialState } from '../features/games/laboratory/model.ts';

test('seleção transporta cartas para o observador sem mudar o estado ou duplicar cartas nas mãos', () => {
  const state = initialState(defaultSettings);
  const choice = { ...state, choice: { cards: [...state.hands[1]] } };
  const hands = presentedHands(choice, 0);
  assert.deepEqual(hands[0], state.hands[1]);
  assert.deepEqual(hands[1], []);
  assert.ok(state.hands[0].length);
  assert.ok(state.hands[1].length);
  assert.equal(presentedHands(state, 0), state.hands);
});

test('linha do tempo mantém pausa de leitura e só conclui depois da entrega', () => {
  assert.deepEqual(routeProgress(0.3, 0.6, 0, 0.5, true), { leg: 0, progress: 1, done: false });
  assert.deepEqual(routeProgress(0.7, 0.6, 0, 0.5, true), { leg: 0, progress: 1, done: false });
  assert.equal(routeProgress(0.95, 0.6, 0, 0.5, true).leg, 1);
  assert.equal(routeProgress(1.1, 0.6, 0, 0.5, true).done, true);
});

test('cartas expostas ficam na área do dono e o cenário misto preserva cartas ocultas', () => {
  const initial = laboratoryReducer(initialState(defaultSettings), { type: 'scenario', mixed: true, settings: defaultSettings });
  assert.equal(initial.hands[0][0].hidden, false);
  assert.equal(initial.hands[1][0].hidden, true);
  const id = initial.hands[0][0].id;
  const exposed = laboratoryReducer(initial, { type: 'expose', seat: 0, id });
  assert.ok(!exposed.hands[0].some(card => card.id === id));
  assert.equal(exposed.exposed[0].at(-1).id, id);
  assert.deepEqual(exposed.discard, []);
  assert.ok(presentedHands(exposed, 0)[0].some(card => card.id === id));
  assert.equal(presentedHands(exposed, 0)[0][0].hidden, false);
  const collected = laboratoryReducer(exposed, { type: 'collect', players: defaultSettings.players });
  assert.ok(collected.exposed.every(hand => hand.length === 0));
  assert.ok(collected.deck.some(card => card.id === id));
});

test('espaçamento compacto preserva curvatura, inclinação e acesso às cartas de todas as mãos', () => {
  for (const [width, height] of [[390, 700], [960, 640], [1600, 650], [2560, 900]]) {
    for (const players of [2, 4, 6, 12]) for (const count of [2, 7, 20, 1000]) for (const cardWidth of [0.72, 1.05]) {
      const counts = Array(players).fill(count), angle = 36;
      const layout = resolveTableLayout({ players, viewer: 0, counts, width, height, angle,
        handLayout: 'spread', cardWidths: Array(players).fill(cardWidth), deck: [-1.5, 0.035, -0.6] });
      const original = resolveTableLayout({ players, viewer: 0, counts, width, height, angle, deck: [-1.5, 0.035, -0.6] });
      for (let place = 0; place < layout.seats.length; place++) {
        const hand = layout.hands[place];
        assert.equal(hand.layout, original.hands[place].layout);
        assert.equal(hand.curve, original.hands[place].curve);
        assert.equal(hand.spatialCurve, original.hands[place].spatialCurve);
        assert.equal(hand.tilt, original.hands[place].tilt);
        assert.equal(hand.spacing, cardWidth + 0.04, 'intervalo discreto, sem afastamento exagerado');
        for (const focus of [0, count]) {
          const window = adaptiveHandWindow(count, hand, focus, place === 0);
          assert.ok(window.length >= 1 && window.start + window.length <= count);
          if (focus === count) assert.equal(window.start + window.length, count, 'a última carta é acessível');
          const poses = handPlacements(window.length, hand);
          for (let i = 1; i < poses.length; i++) {
            const a = poses[i - 1].position, b = poses[i].position;
            assert.ok(Math.hypot(...a.map((n, j) => n - b[j])) >= cardWidth * hand.scale,
              `${width}×${height}, ${players} pessoas, ${count} cartas, assento ${place}: centros devem ter espaço para a largura da carta`);
          }
        }
      }
      const other = resolveTableLayout({ players, viewer: 0, counts: counts.map(n => n + 1), width, height, angle, handLayout: 'spread', deck: [-1.5, 0.035, -0.6] });
      assert.deepEqual(other.fit, layout.fit, 'compras não alteram o enquadramento');
    }
  }
});

test('escolhas temporárias mantêm exatamente o leque anterior, inclusive no Love Letter', () => {
  for (const [width, height] of [[390, 700], [960, 640], [1600, 650]]) {
    const input = { players: 4, viewer: 0, counts: [9, 2, 1, 1], width, height, angle: 36, deck: [-1.5, 0.035, -0.6] };
    const original = resolveTableLayout(input);
    const choosing = resolveTableLayout({ ...input, handLayout: 'spread', choosing: true });
    assert.deepEqual(choosing.hands[0], original.hands[0]);
    assert.deepEqual(choosing.localSeat, original.localSeat);
    assert.deepEqual(choosing.fit, original.fit);
  }
});

test('ações temporárias ficam separadas em linhas, sem formar uma pilha', () => {
  const cards = Array.from({ length: 15 }, (_, i) => ({ id: String(i), value: i }));
  const angle = 36, fit = resolveTableLayout({ players: 4, viewer: 0, counts: [7, 7, 7, 7], width: 1600, height: 800, angle, deck: [-1.5, 0.035, -0.6] }).fit;
  const viewport = { fit, angle, width: 1600, height: 800 };
  for (const targets of [stagingTargets(cards, { x: 0, z: 0.15, scale: 1 }, angle, 3)]) {
    const boxes = targets.map(target => poseBounds(target.pose, viewport));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      assert.ok(a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top);
    }
  }
});


test('cartas temporárias acompanham posição, tamanho e rotação do descarte sem alterar posse', () => {
  const cards = [{ id: 'a', value: 1 }, { id: 'b', value: -1, hidden: true }];
  const before = structuredClone(cards);
  const targets = stagingTargets(cards, { x: 2, z: 1, scale: 1.2, rotation: 90 }, 36, 4);
  assert.ok(targets.every(target => target.pose.position[0] === 2));
  assert.ok(targets[0].pose.position[1] < targets[1].pose.position[1]);
  assert.ok(targets.every(target => target.pose.position[2] === 1 && target.pose.scale === 1.2 && target.pose.rotation[2] === Math.PI / 2));
  assert.equal(targets[1].hidden, true);
  assert.deepEqual(cards, before);
});
