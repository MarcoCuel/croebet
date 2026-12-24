import assert from "node:assert/strict";
import { test } from "node:test";
import { aviadorBetSchema, aviadorMultiplier, aviadorPayout, aviadorTimeTo } from "@croebet/shared";
import { crashPoint, flightEnd, flightOutcome } from "../dist/modules/aviador/math.js";

test("retorno de 96% em qualquer alvo de saque", () => {
  // Varredura uniforme do sorteio: o resultado é determinístico, sem depender da sorte do CI.
  const samples = 1_000_000;
  const targets = [101, 150, 200, 500, 1000, 5000, 10000];
  const wins = targets.map(() => 0);
  for (let index = 1; index <= samples; index++) {
    const crash = crashPoint(index / samples);
    targets.forEach((target, position) => { if (crash >= target) wins[position]++; });
  }
  targets.forEach((target, position) => {
    const returned = wins[position] / samples * target;
    assert.ok(Math.abs(returned - 96) < 0.05, `${target / 100}x devolveu ${returned}%`);
  });
});
test("o sorteio real fica entre 1,00x e 100x", () => {
  for (let index = 0; index < 10_000; index++) {
    const crash = crashPoint();
    assert.ok(Number.isInteger(crash) && crash >= 100 && crash <= 10_000);
  }
  assert.equal(crashPoint(1), 100);
  assert.equal(crashPoint(Number.MIN_VALUE), 10_000);
});
test("desfecho do voo: queda, saque automático no limite e teto", () => {
  const at = aviadorTimeTo;
  assert.equal(aviadorMultiplier(0), 100);
  assert.equal(aviadorMultiplier(at(200)), 200);
  assert.equal(aviadorMultiplier(at(200) - 1), 199);
  assert.equal(flightOutcome({ crash: 250, autoTarget: null }, at(250)), null);
  assert.deepEqual(flightOutcome({ crash: 250, autoTarget: null }, at(251)), { cashout: null });
  assert.equal(flightOutcome({ crash: 250, autoTarget: 250 }, at(249)), null);
  assert.deepEqual(flightOutcome({ crash: 250, autoTarget: 250 }, at(250)), { cashout: 250 });
  assert.deepEqual(flightOutcome({ crash: 250, autoTarget: 251 }, at(251)), { cashout: null });
  assert.deepEqual(flightOutcome({ crash: 10_000, autoTarget: null }, at(10_000)), { cashout: 10_000 });
  assert.equal(flightEnd({ crash: 100, autoTarget: null }), 101);
  assert.equal(aviadorPayout(5, 150), 7);
});
test("contrato recusa apostas quebradas e fora do limite", () => {
  const bet = { requestId: "93089d02-0b34-4b78-9d3e-f2679c190b5b", stake: 5, autoTarget: null };
  assert.equal(aviadorBetSchema.safeParse(bet).success, true);
  for (const change of [{ stake: 0 }, { stake: 1.5 }, { stake: 1001 }, { autoTarget: 100 }, { autoTarget: 10_001 }, { crash: 9999 }])
    assert.equal(aviadorBetSchema.safeParse({ ...bet, ...change }).success, false);
});
