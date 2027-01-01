import { test } from "node:test";
import assert from "node:assert/strict";
import { gameViewSchema, sextouViewSchema } from "@croebet/shared";
import { gameDriver, archivedGame } from "../dist/modules/games/registry.js";
import { pickSextouBot } from "../dist/modules/games/sextou/bot.js";
import { applySextou, canPlaySextou, createSextou, isSextouDue, leaveSextou, projectSextou, sextouStateSchema, sextouTiming } from "../dist/modules/games/sextou/engine.js";

const NOW = 1_800_000_000_000;
const create = (humans, bots = 0, options = {}) => createSextou({ options: { mode: "sextou", ...options }, setup: [
  ...Array.from({ length: humans }, (_, index) => ({ name: `Pessoa ${index + 1}`, kind: "human" })),
  ...Array.from({ length: bots }, (_, index) => ({ name: `Bot ${index + 1}`, kind: "normal" })),
] }, NOW);
const at = state => ({ round: state.round, turn: state.turn });
const choose = (state, seat, card, confirm = true, now = NOW + 1) => applySextou(state, { type: "sextou-choose", seat, ...at(state), card, confirm }, now);
const timeout = state => applySextou(state, { type: "sextou-timeout" }, state.deadline);
/** Table with known cards: two people and one card each. */
function table(rows, hands, options) {
  const state = create(hands.length, 0, options);
  return { ...state, turn: 10, rows, players: state.players.map((player, seat) => ({ ...player, hand: hands[seat] })) };
}
function reveal(state) {
  return state.players.reduce((current, player, seat) => choose(current, seat, player.hand[0]), state);
}

test("Sextou: distribui dez cartas por pessoa e quatro na mesa, sem repetir", () => {
  const state = create(10);
  const dealt = [...state.players.flatMap(player => player.hand), ...state.rows.flat()];
  assert.equal(new Set(dealt).size, 104);
  assert.ok(state.players.every(player => player.hand.length === 10));
  assert.equal(state.deadline, NOW + 20_000);
  for (const players of [2, 3, 4]) {
    const short = create(players, 0, { short: true });
    assert.deepEqual([...short.players.flatMap(player => player.hand), ...short.rows.flat()].sort((a, b) => a - b),
      Array.from({ length: players * 10 + 4 }, (_, index) => index + 1));
  }
  assert.throws(() => create(5, 0, { short: true }));
  assert.throws(() => create(1));
  assert.throws(() => create(11));
});

test("Sextou: resolve da menor para a maior, na fileira mais próxima", () => {
  let state = reveal(table([[10], [20], [30], [40]], [[45], [21]]));
  assert.equal(state.phase, "reveal");
  assert.deepEqual(state.plays.map(play => play.card), [21, 45]);
  state = timeout(state);
  assert.deepEqual([state.phase, state.active, state.rows[1]], ["resolve", 0, [20, 21]]);
  state = timeout(state);
  assert.deepEqual(state.rows[3], [40, 45]);
  assert.ok(state.players.every(player => player.roundScore === 0));
});

test("Sextou: a sexta carta paga as cinco anteriores e recomeça a fileira", () => {
  let state = reveal(table([[10, 11, 12, 15, 55], [70], [80], [90]], [[56], [71]]));
  state = timeout(state);
  assert.deepEqual(state.rows[0], [56]);
  assert.equal(state.players[0].roundScore, 3 + 5 + 1 + 2 + 7);
  assert.deepEqual(state.plays[0], { seat: 0, card: 56, row: 0, paid: 18, low: false });
  assert.match(state.log.at(-1), /sexta carta \(56\) e pagou 18 contas/);
});

test("Sextou: carta menor que todas as fileiras escolhe qual pagar", () => {
  let state = timeout(reveal(table([[10], [22], [30], [40]], [[5], [41]])));
  assert.deepEqual([state.phase, state.active, state.deadline - NOW > 0], ["pay", 0, true]);
  const now = state.deadline - 1;
  assert.equal(canPlaySextou(state, { type: "sextou-pay", seat: 1, ...at(state), row: 0 }, now), false);
  const paid = applySextou(state, { type: "sextou-pay", seat: 0, ...at(state), row: 1 }, now);
  assert.deepEqual([paid.rows[1], paid.players[0].roundScore, paid.phase], [[5], 5, "resolve"]);
  // Out of time, the cheapest row is taken.
  state = timeout(state);
  assert.deepEqual([state.rows[0], state.players[0].roundScore], [[5], 3]);
});

test("Sextou: vale a carta marcada quando o tempo acaba, e uma da mão quando não há marca", () => {
  let state = create(2);
  const [marked] = state.players[0].hand, other = state.players[1].hand;
  state = choose(state, 0, marked, false);
  assert.deepEqual([state.phase, state.players[0].done], ["choose", false]);
  assert.equal(isSextouDue(state, state.deadline - 1), false);
  assert.throws(() => applySextou(state, { type: "sextou-timeout" }, state.deadline - 1));
  state = timeout(state);
  assert.equal(state.plays.find(play => play.seat === 0).card, marked);
  assert.ok(other.includes(state.plays.find(play => play.seat === 1).card));
  assert.ok(state.players.every(player => player.hand.length === 9));
});

test("Sextou: dá para trocar até o último confirmar, e comandos atrasados são recusados", () => {
  const start = create(2), [first, second] = start.players[0].hand;
  let state = choose(choose(start, 0, first), 0, second, false);
  assert.deepEqual([state.players[0].pick, state.players[0].done], [second, false]);
  assert.throws(() => choose(state, 0, start.players[1].hand[0]), /ILLEGAL_ACTION/);
  state = choose(choose(state, 0, second), 1, start.players[1].hand[0]);
  assert.equal(state.phase, "reveal");
  assert.equal(canPlaySextou(state, { type: "sextou-choose", seat: 0, ...at(state), card: first, confirm: true }, NOW + 2), false);
  while (state.phase !== "choose") state = timeout(state);
  assert.equal(state.turn, 2);
  const late = { type: "sextou-choose", seat: 0, round: 1, turn: 1, card: state.players[0].hand[0], confirm: true };
  assert.equal(canPlaySextou(state, late, state.deadline - 1), false);
  assert.equal(canPlaySextou(state, { ...late, turn: 2 }, state.deadline - 1), true);
  assert.equal(canPlaySextou(state, { ...late, turn: 2 }, state.deadline), false);
});

test("Sextou: mãos e escolhas não saem antes da revelação", () => {
  const start = create(2, 1), card = start.players[0].hand[3];
  const state = choose(start, 0, card);
  const own = projectSextou(state, 0, NOW), rival = projectSextou(state, 1, NOW), watcher = projectSextou(state, null, NOW);
  assert.deepEqual([own.hand, own.pick], [start.players[0].hand, card]);
  assert.deepEqual([rival.hand, rival.pick], [start.players[1].hand, null]);
  assert.deepEqual([watcher.hand, watcher.pick], [[], null]);
  for (const view of [rival, watcher]) {
    assert.ok(view.players[0].done);
    assert.deepEqual(Object.keys(view.players[0]).sort(), ["cards", "done", "kind", "name", "roundScore", "score"]);
    assert.deepEqual(view.plays, []);
    assert.equal("bots" in view, false);
  }
  const driver = gameDriver("sextou");
  assert.deepEqual(driver.eventAction({ type: "sextou-choose", seat: 0, round: 1, turn: 1, card, confirm: true }), { type: "step" });
  assert.equal(driver.transient({ type: "sextou-choose", seat: 0, round: 1, turn: 1, card, confirm: false }), true);
  assert.equal(archivedGame(gameViewSchema.parse(watcher)), "sextou");
});

test("Sextou: termina quando alguém chega ao limite, vence quem pagou menos e o empate divide", () => {
  const last = (scores, options) => {
    const state = table([[10], [20], [30], [40]], scores.map((_, seat) => [50 + seat]), options);
    let current = reveal({ ...state, players: state.players.map((player, seat) => ({ ...player, score: scores[seat] })) });
    while (current.phase === "reveal" || current.phase === "resolve") current = timeout(current);
    return current;
  };
  assert.equal(last([65, 10, 10]).phase, "summary");
  const over = last([66, 10, 10]);
  assert.deepEqual([over.phase, over.winners, over.deadline], ["over", [1, 2], null]);
  assert.deepEqual(last([40, 3], { end: "p33" }).winners, [1]);
  assert.equal(last([0, 0], { end: "r1" }).phase, "over");
  assert.equal(last([99, 0], { end: "r3" }).phase, "summary");
});

test("Sextou: o placar avança quando todos confirmam ou quando o tempo acaba", () => {
  const state = table([[10], [20], [30], [40]], [[50], [51]]);
  let summary = reveal(state);
  while (summary.phase !== "summary") summary = timeout(summary);
  assert.equal(summary.duration, sextouTiming.summary);
  const now = summary.deadline - 1, ready = seat => ({ type: "sextou-ready", seat, ...at(summary) });
  const one = applySextou(summary, ready(0), now);
  assert.deepEqual([one.phase, one.players[0].done], ["summary", true]);
  const both = applySextou(one, ready(1), now);
  assert.deepEqual([both.phase, both.round, both.turn, both.players[0].hand.length], ["choose", 2, 1, 10]);
  assert.equal(timeout(summary).round, 2);
});

test("Sextou: um bot assume a vaga de quem sai em qualquer fase", () => {
  const start = create(2), marked = start.players[0].hand[2];
  let state = leaveSextou(choose(start, 0, marked, false), 0, NOW + 2);
  assert.deepEqual([state.players[0].kind, state.players[0].pick, state.players[0].done], ["normal", marked, true]);
  assert.equal(projectSextou(state, 0, NOW).hand.length, 0);
  state = choose(state, 1, state.players[1].hand[0], true, NOW + 3);
  assert.equal(state.phase, "reveal");
  const paying = timeout(reveal(table([[10], [22], [30], [40]], [[5], [41]])));
  assert.equal(leaveSextou(paying, 0, NOW).phase, "resolve");
  assert.throws(() => leaveSextou(state, 0, NOW));
});

test("Sextou: o bot joga só com a própria mão e evita a fileira cheia", () => {
  const rows = [[1, 2, 3, 4, 55], [60], [70], [80]];
  for (let index = 0; index < 50; index++) assert.equal(pickSextouBot([57, 61], rows, 4, 104), 61);
});

test("Sextou: partidas só de bots terminam em todos os tamanhos de mesa", () => {
  const driver = gameDriver("sextou");
  for (const options of [{}, { end: "r1" }, { end: "p33", short: true }]) for (let players = 2; players <= (options.short ? 4 : 10); players++) {
    let state = create(0, players, options), steps = 0;
    while (state.phase !== "over") {
      assert.ok(++steps < 20_000);
      const now = state.phase === "choose" && state.bots.length ? state.bots[0].at : state.deadline;
      state = applySextou(state, { type: state.phase === "choose" && state.bots.length ? "sextou-bot-step" : "sextou-timeout" }, now);
      sextouStateSchema.parse(state);
      sextouViewSchema.parse(projectSextou(state, null, now));
      assert.ok(state.rows.every(row => row.length >= 1 && row.length <= 5));
    }
    const least = Math.min(...state.players.map(player => player.score));
    assert.ok(state.winners.every(seat => state.players[seat].score === least));
    const totals = state.players.map((_, seat) => state.history.reduce((sum, round) => sum + round[seat], 0));
    assert.deepEqual(totals, state.players.map(player => player.score));
    assert.ok(driver.finished(state));
  }
});
