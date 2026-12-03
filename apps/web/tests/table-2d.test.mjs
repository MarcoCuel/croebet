import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prepareSoloSvg, soloSvgFile } from '../features/games/solo/solo-svg.ts';
import { tableSeats } from '../features/games/table-2d/seat-layout.ts';

test('mesa de 2 a 10 vagas mantém ordem circular e reserva a mão local', () => {
  for (let count = 2; count <= 10; count++) {
    for (const local of [undefined, ...Array.from({ length: count }, (_, index) => index)]) {
      const { seats, lastRow } = tableSeats(count, local);
      assert.equal(seats.length, count - Number(local !== undefined));
      assert.equal(new Set(seats.map(({ row, column }) => `${row}:${column}`)).size, seats.length);
      for (const [index, { seat, row, column }] of seats.entries()) {
        assert.equal(seat, (index + (local === undefined ? 0 : local + 1)) % count);
        assert.ok(row >= 1 && row <= lastRow && column >= 1 && column <= 9);
      }
    }
  }
});

test('SVG do Solo troca exclusivamente o preenchimento cinza e isola IDs e referências', async () => {
  const files = [...Array.from({ length: 9 }, (_, i) => `${i + 1}.svg`), 'block.svg', 'rotate.svg', 'more2.svg', 'more4.svg', 'change.svg', 'COLOR.svg'];
  for (const file of files) {
    const source = await readFile(new URL(`../public/games/solo/${file}`, import.meta.url), 'utf8');
    const first = prepareSoloSvg(source, 'solo-a');
    const second = prepareSoloSvg(source, 'solo-b');
    const ids = markup => [...markup.matchAll(/\bid="([^"]+)"/g)].map(([, value]) => value);
    const references = markup => [...markup.matchAll(/url\(#([^)]+)\)|\bhref="#([^"]+)"/g)].map(([, url, href]) => url ?? href);
    const fills = markup => [...markup.matchAll(/\bfill="([^"]+)"/g)].map(([, fill]) => fill);
    assert.ok(ids(first).length > 0, file);
    assert.ok(references(first).every(id => ids(first).includes(id)), file);
    assert.ok(ids(second).every(id => !ids(first).includes(id)), file);
    assert.deepEqual(fills(first), fills(source).map(fill => fill === '#666666' ? 'var(--solo-card-color, #666666)' : fill), file);
    assert.match(first, /viewBox="0 0 586 888"/);
  }
  assert.equal(soloSvgFile({ kind: 'reverse' }), 'rotate.svg');
  assert.equal(soloSvgFile({ kind: 'draw4' }), 'more4.svg');
  assert.equal(soloSvgFile({ kind: 'swap' }), 'change.svg');
  assert.equal(soloSvgFile({ kind: 'wild' }), 'COLOR.svg');
  assert.equal(soloSvgFile({ kind: 'rotate' }), undefined);
});
