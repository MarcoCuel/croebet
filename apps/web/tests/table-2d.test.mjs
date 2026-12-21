import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { soloCardColors, soloCardFile } from '../features/games/solo/solo-card-art.ts';
import { tableSeats } from '../features/games/table-2d/seat-layout.ts';

test('mesa de 2 a 10 vagas mantém ordem circular e reserva a mão local', () => {
  for (let count = 2; count <= 10; count++) {
    for (const local of [undefined, ...Array.from({ length: count }, (_, index) => index)]) {
      const { seats, lastRow } = tableSeats(count, local);
      assert.equal(seats.length, count - Number(local !== undefined));
      assert.equal(new Set(seats.map(({ row, column }) => `${row}:${column}`)).size, seats.length);
      if (local === undefined) {
        assert.ok(seats.some(({ row }) => row === 1));
        assert.ok(seats.some(({ row }) => row === lastRow));
        const upper = seats.filter(({ row }) => row === 1).map(({ column }) => column).sort();
        const lower = seats.filter(({ row }) => row === lastRow).map(({ column }) => column).sort();
        if (count % 2 === 0) assert.deepEqual(upper, lower);
      }
      for (const [index, { seat, row, column }] of seats.entries()) {
        assert.equal(seat, (index + (local === undefined ? 0 : local + 1)) % count);
        assert.ok(row >= 1 && row <= lastRow && column >= 1 && column <= 9);
      }
    }
  }
});

test('mesa de quatro vagas sem mão local usa os quatro lados da mesa', () => {
  assert.deepEqual(tableSeats(4).seats.map(({ row, column }) => [row, column]),
    [[2, 1], [1, 5], [2, 9], [3, 5]]);
});

test('cartas do Solo apontam para PNGs e usam os quatro tokens da Croebet', async () => {
  const cards = [
    ...Array.from({ length: 9 }, (_, i) => [{ kind: 'number', number: i + 1 }, `${i + 1}.png`]),
    [{ kind: 'skip' }, 'block.png'], [{ kind: 'reverse' }, 'reverse-ccw.png'],
    [{ kind: 'draw2' }, 'more2.png'], [{ kind: 'draw4' }, 'more4.png'],
    [{ kind: 'swap' }, 'change.png'], [{ kind: 'wild' }, 'color.png'],
    [{ kind: 'rotate' }, 'rotate.png'],
  ];
  for (const [card, file] of cards) {
    assert.equal(soloCardFile(card), file);
    const png = await readFile(new URL(`../public/games/solo/${file}`, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png[25], 6, `${file} deve usar RGBA`);
  }
  assert.equal(soloCardFile({ kind: 'reverse' }, 1), 'reverse-cw.png');
  const clockwise = await readFile(new URL('../public/games/solo/reverse-cw.png', import.meta.url));
  assert.equal(clockwise.subarray(1, 4).toString(), 'PNG');
  assert.deepEqual(Object.values(soloCardColors).map(classes => classes.split(' ')[0]),
    ['bg-brand', 'bg-secondary', 'bg-tertiary', 'bg-quaternary']);
});
