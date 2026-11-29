import assert from "node:assert/strict";
import { test } from "node:test";
import { gameDefinitions, gameEventActionSchema, gameOptionsForPlayers, spyfallOptionsSchema, spyfallViewSchema } from "@croebet/shared";
import { spyfallDriver } from "../dist/modules/games/spyfall/driver.js";
import { applySpyfall, canAct, createSpyfall, expireSpyfall, projectSpyfall, spyCountFor } from "../dist/modules/games/spyfall/engine.js";

const time = 1_000;
const lastIndex = length => length - 1;
const setup = n => Array.from({ length: n }, (_, index) => ({ name: "Jogador " + index, kind: "human" }));
const options = (mode, overrides) => spyfallOptionsSchema.parse({ mode, rounds: "1", ...overrides });
const game = (mode = "spyfall1", count = 4, overrides) => createSpyfall(setup(count), options(mode, overrides), { now: time, random: lastIndex });
const act = (state, type, seat, payload) => applySpyfall(state, { type: "spyfall-" + type, seat, ...payload }, time + 1);
const expire = state => expireSpyfall(state, state.deadline, lastIndex);
const absent = ({ locationId, options }) => projectSpyfall(game(options.mode, 4, { pack: options.pack }), null).locations.find(location => location.id !== locationId).id;
const vote = (state, approve) => {
  for (let seat = 0; seat < state.players.length && state.phase === "vote"; seat++) {
    if (seat === state.vote.suspect || seat === state.vote.by) continue;
    state = applySpyfall(state, { type: "spyfall-vote", seat, approve: typeof approve === "boolean" ? approve : approve(seat) }, state.deadline - 1);
  }
  return state;
};
const accusation = (state, by, target) => act(state, "accuse", by, { target });

test("dois modos, limites, baralhos opcionais e duração recomendada", () => {
  const definition = gameDefinitions.spyfall;
  assert.equal(definition.developmentOnly, true);
  assert.equal(gameOptionsForPlayers(definition, definition.defaults, 9).mode, "spyfall2");
  assert.throws(() => game("spyfall1", 9));
  assert.throws(() => game("spyfall2", 2));
  assert.throws(() => game("spyfall2", 13));
  assert.equal(game("spyfall1").deadline - time, 480_000);
  for (const [count, minutes] of [[3, 6], [5, 7], [7, 8], [9, 9], [12, 10]]) {
    assert.equal(game("spyfall2", count).deadline - time, minutes * 60_000);
  }
  assert.equal(game("spyfall1", 3, { minutes: "15" }).deadline - time, 900_000);
  assert.equal(spyCountFor(options("spyfall2"), 8), 1);
  assert.equal(spyCountFor(options("spyfall2"), 9), 2);
  assert.equal(spyCountFor(options("spyfall2", { spyCount: "one" }), 12), 2);
  assert.equal(spyCountFor(options("spyfall2", { spyCount: "two" }), 3), 2);
  assert.throws(() => options("spyfall1", { spyCount: "two" }));
  assert.equal(projectSpyfall(game("spyfall1", 8), null).locations.length, 30);
  assert.equal(projectSpyfall(game("spyfall2", 12), null).locations.length, 20);
  assert.equal(projectSpyfall(game("spyfall1", 8, { pack: "combined" }), null).locations.length, 50);
  const deck = game("spyfall2", 12, { pack: "classic" });
  assert.equal(projectSpyfall(deck, null).locations.length, 30);
  assert.equal(deck.roles.filter(Boolean).length, 10);
  assert.equal(new Set(game("spyfall2", 12).roles.filter(Boolean)).size, 10);
});

test("perguntas seguem o distribuidor e impedem réplica ao último interlocutor", () => {
  let state = game();
  assert.equal(state.dealer, 3);
  assert.throws(() => act(state, "ask", 2, { target: 0, text: "Qual é a função daqui?" }), /ILLEGAL_ACTION/);
  state = act(state, "ask", 3, { target: 1, text: "Qual é a função daqui?" });
  assert.equal(state.turn, 1);
  assert.throws(() => act(state, "ask", 1, { target: 0, text: "Mais uma pergunta?" }), /ILLEGAL_ACTION/);
  state = act(state, "answer", 1, { text: "Depende muito do horário." });
  assert.deepEqual(projectSpyfall(state, 1).askTargets, [0, 2]);
  assert.throws(() => act(state, "ask", 1, { target: 3, text: "Pode repetir?" }), /ILLEGAL_ACTION/);
  assert.equal(canAct(state, { type: "spyfall-reveal", seat: 0 }, state.deadline), false);
});

test("acusação antecipada pausa, não permite palpite e consome uma tentativa quando rejeitada", () => {
  const initial = game();
  const voting = accusation(initial, 1, 2);
  assert.equal(voting.phase, "vote");
  assert.throws(() => act(voting, "reveal", 0), /ILLEGAL_ACTION/);
  assert.throws(() => act(voting, "vote", 2, { approve: true }), /ILLEGAL_ACTION/);
  assert.throws(() => act(voting, "vote", 1, { approve: true }), /ILLEGAL_ACTION/);
  const resumed = vote(voting, false);
  assert.equal(resumed.deadline, voting.deadline - 1 + initial.deadline - (time + 1));
  assert.deepEqual(resumed.usedAccusations, [1]);
  assert.throws(() => accusation(resumed, 1, 0), /ILLEGAL_ACTION/);
  assert.deepEqual(vote(accusation(game(), 2, 0), true).result.points, [0, 1, 2, 1]);
  assert.deepEqual(vote(accusation(game(), 2, 1), true).result.points, [4, 0, 0, 0]);
});

test("Clássico usa indicações finais, aceita repetir suspeito e premia o acusador que conseguiu a condenação", () => {
  let state = expire(expire(game()));
  const nominate = target => applySpyfall(state, { type: "spyfall-accuse", seat: (state.dealer + state.finalIndex) % 4, target }, state.deadline - 2);
  assert.equal(state.phase, "nomination");
  state = vote(nominate(0), false);
  state = expire(state); // A próxima pessoa passa por tempo esgotado.
  state = vote(nominate(0), true);
  assert.deepEqual(state.result.points, [0, 2, 1, 1]);
  assert.deepEqual(state.winners, [1]);
  state = expire(expire(game()));
  for (let i = 0; i < 4; i++) state = expire(state);
  assert.equal(state.result.reason, "uncaught");
  assert.deepEqual(state.result.points, [2, 0, 0, 0]);
});

test("Expandido usa N−2 votos, mantém bônus do primeiro acusador e aplica Velhos conhecidos", () => {
  const initial = game("spyfall2", 5, { spyCount: "two" });
  const failed = vote(accusation(initial, 3, 0), false);
  const discovered = vote(accusation(failed, 4, 0), seat => seat !== 1);
  assert.deepEqual(discovered.result.points, [0, 1, 1, 2, 1]);
  const friends = game("spyfall2", 5, { knownSpies: true, spyCount: "two" });
  assert.equal(projectSpyfall(friends, 0).card.partner, 1);
  const lost = vote(accusation(friends, 4, 0), seat => seat !== 1);
  assert.deepEqual(lost.result.points, [0, 0, 1, 1, 2]);
  const final = expire(expire(failed));
  assert.equal(final.vote.suspect, 4);
  assert.equal(final.vote.by, null);
  const next = vote(final, false);
  assert.equal(next.vote.suspect, 0);
  assert.deepEqual(vote(next, seat => seat !== 1).result.points, [0, 1, 1, 2, 1]);
  const wrongTarget = vote(expire(expire(game("spyfall2", 5, { spyCount: "two" }))), true);
  assert.deepEqual(wrongTarget.result.points, [4, 4, 0, 0, 0]);
});

test("palpites dos espiões são sequenciais e pontuam separadamente", () => {
  for (const [firstCorrect, secondCorrect, points] of [
    [false, true, [2, 4, 0, 0]],
    [true, true, [4, 4, 0, 0]],
    [false, false, [0, 0, 1, 1]],
  ]) {
    const state = game("spyfall2", 4, { spyCount: "two" });
    const revealed = act(state, "reveal", 0);
    assert.throws(() => act(revealed, "guess", 1, { locationId: state.locationId }), /ILLEGAL_ACTION/);
    assert.throws(() => act(revealed, "guess", 0, { locationId: "outro-baralho" }), /ILLEGAL_ACTION/);
    const wrong = absent(state);
    const waiting = act(revealed, "guess", 0, { locationId: firstCorrect ? state.locationId : wrong });
    assert.equal(waiting.phase, "guess");
    assert.equal(projectSpyfall(waiting, 1).previousGuess.id, firstCorrect ? state.locationId : wrong);
    assert.deepEqual(act(waiting, "guess", 1, { locationId: secondCorrect ? state.locationId : wrong }).result.points, points);
  }
  const state = game("spyfall2", 4, { spyCount: "two" });
  const guessing = act(act(state, "reveal", 0), "guess", 0, { locationId: state.locationId });
  assert.deepEqual(expire(guessing).result.points, [4, 2, 0, 0]);
  const classic = game();
  const lost = act(act(classic, "reveal", 0), "guess", 0, { locationId: absent(classic) });
  assert.deepEqual(lost.result.points, [0, 1, 1, 1]);
  assert.deepEqual(lost.winners, [1, 2, 3]);
});

test("rodadas não repetem locais e a posição de distribuição segue cada edição", () => {
  for (const mode of ["spyfall1", "spyfall2"]) {
    const initial = game(mode, 4, { rounds: "2" });
    const won = act(act(initial, "reveal", 0), "guess", 0, { locationId: initial.locationId });
    assert.equal(won.phase, "summary");
    const next = expire(won);
    assert.equal(next.round, 2);
    assert.notEqual(next.locationId, initial.locationId);
    assert.equal(next.dealer, mode === "spyfall1" ? initial.spies[0] : (initial.dealer + 1) % initial.players.length);
    assert.equal(next.players[0].points, 4);
    assert.equal(next.result, null);
  }
});

test("projeções validam cartas individuais e excluem palpites, papéis e alternativas privadas dos frames", () => {
  const state = game("spyfall2", 4, { spyCount: "two" });
  assert.deepEqual(projectSpyfall(state, 0).card, { kind: "spy", partner: null });
  assert.deepEqual(projectSpyfall(state, 1).card, { kind: "spy", partner: null });
  assert.equal(projectSpyfall(state, 2).card.role, state.roles[2]);
  assert.notEqual(projectSpyfall(state, 2).card.role, projectSpyfall(state, 3).card.role);
  const reveal = act(state, "reveal", 0);
  const command = { type: "spyfall-guess", seat: 0, locationId: state.locationId };
  assert.deepEqual(gameEventActionSchema.parse(spyfallDriver.eventAction(command)), { type: "step" });
  const waiting = applySpyfall(reveal, command, time + 1);
  for (const secret of [state, reveal, waiting, expire(waiting)]) {
    const audience = spyfallViewSchema.parse(spyfallDriver.project(secret));
    assert.equal(audience.card, null);
    assert.equal(audience.guesser, null);
    assert.equal(audience.previousGuess, null);
    assert.deepEqual(audience.legalActions, []);
    assert.deepEqual(audience.askTargets, []);
    assert.deepEqual(audience.accuseTargets, []);
    if (audience.recap) assert.equal(audience.recap.reveal, null);
  }
  const replaced = spyfallDriver.replace(waiting, 2);
  assert.equal(spyfallDriver.projectFor(replaced, 2).card, null);
  assert.ok(spyfallDriver.projectFor(expire(waiting), 2).recap.reveal);
});
