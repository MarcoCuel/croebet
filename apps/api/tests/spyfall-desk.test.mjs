import { test } from "node:test";
import assert from "node:assert/strict";
import { gameDriver, gameDriverForVersion } from "../dist/modules/games/registry.js";
const d = gameDriver("spyfall");
const make = (options = {}, count = 4) => d.create({ setup: Array.from({ length: count }, (_, i) => ({ name: `P${i}`, kind: "human" })), options: { mode: "investigation", ...options } });
const action = (seat, key) => ({ type: "social-choice", game: "spyfall", seat, key });
const move = (s, seat, key) => d.apply(s, action(seat, key));
const voteKey = (s, seat, yes = true) => d.projectFor(s, seat).choices.find(c => c.key.endsWith(yes ? ":yes" : ":no")).key;

test("mesa v3 preserva motores antigos e não controla a conversa", () => {
  assert.equal(d.rulesVersion, 4);
  assert.ok(gameDriverForVersion("spyfall", 1)); assert.ok(gameDriverForVersion("spyfall", 2));
  const s = make();
  assert.equal(s.phase, "discuss"); assert.equal(s.totalRounds, 5); assert.equal(s.minutes, 8);
  for (let i = 0; i < 4; i++) {
    const v = d.projectFor(s, i);
    assert.ok(v.choices.some(c => c.key === "pause"));
    assert.ok(!v.choices.some(c => c.input));
  }
  assert.deepEqual(d.project(s).notes, []); assert.deepEqual(d.project(s).choices, []);
  assert.deepEqual(d.eventAction(action(s.spies[0], `guess:${s.place}`)), { type: "step" });
  assert.throws(() => move(s, 0, "ask:1"), /ILLEGAL/);
  const spy = s.spies[0];
  assert.ok(!d.projectFor(s, spy).notes.join().includes(s.roles[spy]));
  assert.equal(d.authorize(s, 1, action(0, "pause")), false);
  assert.deepEqual(d.projectFor(d.replace(s, spy), null).notes, []);
});

test("pausa e retomada preservam duração e timeout somente no servidor", () => {
  let s = make({ minutes: "3", rounds: "1", roles: false });
  assert.ok(d.projectFor(s, s.players.findIndex((_, i) => !s.spies.includes(i))).notes.every(n => !n.includes(" · ")));
  s.until = Date.now() + 50000;
  s = move(s, 2, "pause");
  assert.equal(d.project(s).deadline, null); assert.equal(d.automatic(s), null);
  assert.ok(s.remaining > 49000 && s.remaining <= 50000);
  assert.throws(() => move(s, s.spies[0], `guess:${s.place}`), /ILLEGAL/);
  s = move(s, 1, "resume"); assert.ok(s.until > Date.now() + 49000);
  assert.throws(() => move(s, s.turn, "timeout"), /ILLEGAL/);
  s.until = Date.now() - 1;
  assert.deepEqual(d.projectFor(s, 0).choices, []);
  s = d.apply(s, d.automatic(s)); assert.equal(s.phase, "final");
  while (s.phase === "final") s = move(s, s.turn, "pass");
  assert.equal(s.phase, "over"); assert.equal(s.players[s.spies[0]].score, 2);
});

test("votos simultâneos ficam secretos, exigem unanimidade e vinculam à acusação", () => {
  let s = make(); s.spies = [3]; s.until = Date.now() + 70000;
  s = move(s, 0, "accuse:3");
  const a = voteKey(s, 1), b = voteKey(s, 2);
  assert.ok(d.concurrentActions(action(1, a)));
  assert.equal(d.authorize(s, 3, action(3, a)), false);
  s = move(s, 2, b);
  assert.equal(s.phase, "vote"); assert.deepEqual(d.project(s).investigation.submitted, [0, 2]);
  assert.equal("votes" in d.project(s), false);
  assert.throws(() => move(s, 2, b), /ILLEGAL/);
  s = move(s, 1, voteKey(s, 1, false));
  assert.equal(s.phase, "discuss"); assert.ok(s.until > Date.now() + 69000);
  assert.ok(!d.projectFor(s, 0).choices.some(c => c.key.startsWith("accuse:")));
  s = move(s, 1, "accuse:3");
  assert.equal(d.authorize(s, 2, action(2, b)), false);
  for (const seat of [2, 0]) s = move(s, seat, voteKey(s, seat));
  assert.equal(s.phase, "reveal"); assert.deepEqual(s.players.map(p => p.score), [1, 2, 1, 0]);
  s = move(s, s.turn, "next"); assert.deepEqual(s.called, []); assert.equal(s.round, 2);
});

test("palpites e condenação incorreta resolvem pontuação e revelação", () => {
  for (const correct of [true, false]) {
    let s = make({ rounds: "1" }); const spy = s.spies[0];
    s = move(s, spy, `guess:${correct ? s.place : (s.place + 1) % 30}`);
    assert.equal(s.phase, "over"); assert.equal(s.players[spy].score, correct ? 4 : 0);
    assert.ok(d.project(s).board.some(line => line.startsWith("Local:")));
  }
  let s = make({ rounds: "1" }); s.spies = [3];
  s = move(s, 0, "accuse:1");
  for (const seat of [3, 2]) s = move(s, seat, voteKey(s, seat));
  assert.equal(s.phase, "over"); assert.equal(s.players[3].score, 4);
});

test("Expandido mantém adaptação de aliados e final dá chance extra aos acusadores", () => {
  let s = make({ mode: "investigation-expanded" }, 6); s.spies = [4, 5];
  assert.equal(d.project(s).investigation.expanded, true);
  s = move(s, 4, `guess:${(s.place + 1) % 30}`);
  assert.equal(s.phase, "discuss"); assert.equal(s.players[4].active, false);
  s.called = [0]; s.until = Date.now() - 1;
  s = d.apply(s, d.automatic(s));
  assert.ok(d.projectFor(s, 0).choices.some(c => c.key.startsWith("accuse:")));
  s = move(s, 0, "accuse:5");
  for (const seat of [3, 2, 1]) s = move(s, seat, voteKey(s, seat));
  assert.equal(s.phase, "reveal");
});
