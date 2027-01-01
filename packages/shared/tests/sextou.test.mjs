import { test } from "node:test";
import assert from "node:assert/strict";
import { createMatchSchema, getGameDefinition, sextouActionSchema, sextouCost, sextouOptionsSchema, sextouPlayerLimit, sextouRowCost, sextouTargetRow, sextouTopCard } from "../dist/index.js";

test("Sextou: o baralho tem 104 cartas e soma 171 contas", () => {
  const cards = Array.from({ length: 104 }, (_, index) => index + 1);
  const count = cost => cards.filter(card => sextouCost(card) === cost).length;
  assert.deepEqual([1, 2, 3, 5, 7].map(count), [76, 9, 10, 8, 1]);
  assert.equal(sextouRowCost(cards), 171);
  assert.deepEqual([55, 66, 100, 15, 67, 69].map(sextouCost), [7, 5, 3, 2, 1, 1]);
});

test("Sextou: a carta vai para a fileira menor e mais próxima", () => {
  const rows = [[10], [3, 40], [70], [90]];
  assert.equal(sextouTargetRow(rows, 41), 1);
  assert.equal(sextouTargetRow(rows, 39), 0);
  assert.equal(sextouTargetRow(rows, 104), 3);
  assert.equal(sextouTargetRow(rows, 5), null);
});

test("Sextou: opções, limites e baralho curto", () => {
  const options = sextouOptionsSchema.parse({ mode: "sextou" });
  assert.deepEqual(options, { mode: "sextou", end: "p66", seconds: "20", short: false });
  assert.equal(sextouPlayerLimit(options), 10);
  assert.equal(sextouPlayerLimit({ ...options, short: true }), 4);
  assert.equal(sextouTopCard(options, 4), 104);
  assert.equal(sextouTopCard({ ...options, short: true }, 4), 44);
  assert.equal(sextouOptionsSchema.safeParse({ mode: "sextou", end: "p50" }).success, false);
  const room = { requestId: "a3a0c1de-0000-4000-8000-000000000001", game: "sextou", development: false, entryAmount: 0 };
  assert.equal(createMatchSchema.safeParse({ ...room, capacity: 10, options }).success, true);
  assert.equal(createMatchSchema.safeParse({ ...room, capacity: 5, options: { ...options, short: true } }).success, false);
  assert.equal(createMatchSchema.safeParse({ ...room, capacity: 11, options }).success, false);
  const definition = getGameDefinition("sextou");
  assert.deepEqual([definition.beta, definition.croins], [true, false]);
});

test("Sextou: comandos recusam cartas e fileiras inexistentes", () => {
  const turn = { seat: 0, round: 1, turn: 1 };
  assert.equal(sextouActionSchema.safeParse({ type: "sextou-choose", ...turn, card: 105, confirm: true }).success, false);
  assert.equal(sextouActionSchema.safeParse({ type: "sextou-pay", ...turn, row: 4 }).success, false);
  assert.equal(sextouActionSchema.safeParse({ type: "sextou-pay", ...turn, row: 3 }).success, true);
});
