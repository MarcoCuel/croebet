import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { communityWordSchema, codenamesViewSchema, createMatchSchema, gameCommandSchema, normalizeWord } from "@croebet/shared";
import { codenamesDriver } from "../dist/modules/games/codenames/driver.js";
import { authorizeBoard, changeBoardMember, createBoard, expireGuesses, otherTeam, parseBoard, playBoard, projectBoard } from "../dist/modules/games/codenames/engine.js";

const migration = readFileSync(new URL("../drizzle/0062_codenames.sql", import.meta.url), "utf8");
const seed = [...migration.matchAll(/\('([\p{L} -]+)','([a-z -]+)'\)/gu)].map(([, word, normalized]) => ({ word, normalized }));
const words = seed.map(item => item.word);
const zero = () => 0;
const roster = [{ name: "Mestre", team: "secondary" }, { name: "Agente", team: "secondary" }, { name: "Equipe rosa", team: "brand" }];
const game = "codenames";
const setup = () => createBoard(words, roster, 1, zero);
const play = (state, seat, action) => playBoard(state, seat, { game, ...action }, 1000);
const claim = state => play(state, 0, { type: "word-master", claim: true });
const clue = (state, quantity) => play(claim(state), 0, { type: "word-clue", turn: state.round, clue: { word: "Horizontes", quantity } });
const guess = (state, cell, seat = 1) => play(state, seat, { type: "word-guess", turn: state.round, guess: state.guesses, cell });
const indexOf = (state, identity) => state.cards.findIndex(card => card.identity === identity && !card.revealed);

test("banco inicial original e tabuleiros com 25 palavras distintas, grafia e distribuição por equipe", () => {
  assert.equal(seed.length, 512);
  assert.equal(new Set(seed.map(item => item.normalized)).size, 512);
  for (const { word, normalized } of seed) {
    assert.equal(communityWordSchema.parse(word), word);
    assert.equal(normalizeWord(word), normalized);
  }
  assert.equal(normalizeWord("  CHÁ   gelado  "), normalizeWord("cha gelado"));
  for (const random of [zero, n => n - 1]) {
    const state = createBoard([...words, words[0].toUpperCase()], roster, 2, random);
    const count = identity => state.cards.filter(card => card.identity === identity).length;
    assert.equal(new Set(state.cards.map(card => normalizeWord(card.word))).size, 25);
    assert.equal(count(state.team), 9);
    assert.equal(count(otherTeam(state.team)), 8);
    assert.equal(count("neutral"), 7);
    assert.equal(count("assassin"), 1);
  }
});

test("a próxima rodada usa as equipes escolhidas na sala e preserva as demais", async () => {
  const previous = setup();
  const client = { query: async () => ({ rows: words.slice(0, 25).map(word => ({ word })) }) };
  const options = { mode: "codenames", name: "Sala de teste" };
  const prepared = await codenamesDriver.prepareSetup(client, {
    options,
    setup: roster.map(person => ({ kind: "human", name: person.name })),
    content: { selectedTeams: ["brand", null, undefined], selectedMasters: [true, false, false] },
    previous: { state: previous, seats: [0, 1, 2] },
  });
  const next = codenamesDriver.create(prepared);
  assert.deepEqual(next.players.map(person => person.team), ["brand", null, "brand"]);
  assert.deepEqual(next.players.map(({ master, exposed }) => [master, exposed]), [[true, true], [false, false], [false, false]]);
  assert.equal(createMatchSchema.safeParse({
    requestId: "a64001ad-cca7-4597-b9ab-01f76022b1c6", game, capacity: 12, development: true,
    options: { ...options, teamChoices: { "a64001ad-cca7-4597-b9ab-01f76022b1c6": "brand" } },
  }).success, false);
});

test("pista normal, limite N+1 e confirmação vinculada à tentativa e ao turno", () => {
  const initial = setup();
  assert.equal(play(initial, 1, { type: "word-clue", turn: 1, clue: { word: "Horizontes", quantity: 1 } }), initial);
  const start = clue(initial, 1);
  assert.equal(start.phase, "guess");
  assert.equal(start.limit, 2);
  const target = indexOf(start, start.team);
  assert.equal(play(start, 1, { type: "word-pass", turn: 1, guess: 0 }), start);
  const after = guess(start, target);
  const nextTarget = indexOf(after, after.team);
  assert.equal(after.guesses, 1);
  assert.equal(play(after, 1, { type: "word-guess", turn: 1, guess: 0, cell: nextTarget }), after);
  assert.equal(guess(after, target), after);
  const next = guess(after, nextTarget);
  assert.equal(next.team, "brand");
  assert.equal(next.round, 2);
  assert.equal(next.clue, null);
  assert.equal(next.phase, "clue");
  assert.equal(play(next, 0, { type: "word-clue", turn: 1, clue: start.clue }), next);
});

test("o tempo de palpites começa com a pista, vence no prazo e aceita tabuleiros antigos", () => {
  const initial = createBoard(words, roster, 1, zero, 30);
  assert.equal(initial.guessDeadline, null);
  const timed = clue(initial, "unlimited");
  assert.equal(projectBoard(timed, null).guessDeadline, 31000);
  const action = { game, type: "word-guess", turn: 1, guess: 0, cell: indexOf(timed, timed.team) };
  assert.equal(authorizeBoard(timed, 1, action, 30999), true);
  assert.equal(authorizeBoard(timed, 1, action, 31000), false);
  assert.equal(expireGuesses(timed, 30999), timed);
  const next = expireGuesses(timed, 31000);
  assert.equal(next.team, "brand");
  assert.equal(next.phase, "clue");
  assert.equal(next.guessDeadline, null);
  assert.equal(next.guesses, 0);
  assert.equal(expireGuesses(next, 32000), next);
  const legacy = setup();
  delete legacy.guessDeadline;
  delete legacy.guessSeconds;
  assert.equal(clue(parseBoard(legacy), 1).guessDeadline, null);
});

test("pistas zero e ilimitada permitem continuar até errar ou passar após um acerto", () => {
  for (const quantity of [0, "unlimited"]) {
    let state = clue(setup(), quantity);
    assert.equal(state.limit, null);
    for (let index = 0; index < 3; index++) state = guess(state, indexOf(state, state.team));
    assert.equal(state.round, 1);
    const passed = play(state, 1, { type: "word-pass", turn: 1, guess: 3 });
    assert.equal(passed.round, 2);
    assert.equal(passed.team, "brand");
  }
});

test("neutra e adversária terminam o turno e palavra adversária conta para a outra equipe", () => {
  for (const identity of ["neutral", "brand"]) {
    const initial = clue(setup(), 2);
    const state = guess(initial, indexOf(initial, identity));
    assert.equal(state.team, "brand");
    assert.equal(state.winner, null);
    assert.equal(state.remaining.brand, identity === "brand" ? 7 : 8);
    assert.equal(state.remaining.secondary, 9);
  }
});

test("vitória por equipe e derrota instantânea com a carta assassina", () => {
  const initial = clue(setup(), "unlimited");
  const assassin = guess(initial, indexOf(initial, "assassin"));
  assert.equal(assassin.winner, "brand");
  assert.equal(assassin.phase, "finished");
  assert.equal(projectBoard(assassin, null).cards.filter(card => card.identity).length, 25);
  let finished = initial;
  for (let count = 0; count < 9; count++) finished = guess(finished, indexOf(finished, "secondary"));
  assert.equal(finished.winner, "secondary");
  assert.equal(finished.remaining.secondary, 0);
  const opponentNearlyWon = { ...initial, remaining: { ...initial.remaining, brand: 1 },
    cards: initial.cards.map((card, index) => card.identity === "brand" && index !== indexOf(initial, "brand") ? { ...card, revealed: true } : card) };
  assert.equal(guess(opponentNearlyWon, indexOf(opponentNearlyWon, "brand")).winner, "brand");
});

test("mestres ficam fixos até saírem e não voltam como agentes no mesmo tabuleiro", () => {
  const state = claim(setup());
  const full = play(state, 1, { type: "word-master", claim: true });
  assert.equal(full, state);
  assert.ok(projectBoard(state, 0).cards.every(card => card.identity));
  for (const viewer of [1, 2, null]) {
    const view = codenamesViewSchema.parse(projectBoard(state, viewer));
    assert.ok(view.cards.every(card => card.identity === null));
    assert.ok(view.cards.every(card => card.signals.length === 0));
  }
  const clueSent = play(state, 0, { type: "word-clue", turn: 1, clue: { word: "Horizontes", quantity: 1 } });
  assert.equal(play(clueSent, 0, { type: "word-team", team: "brand" }), clueSent);
  assert.equal(play(clueSent, 0, { type: "word-team", team: null }), clueSent);
  assert.equal(play(clueSent, 0, { type: "word-master", claim: false }), clueSent);
  const left = changeBoardMember(clueSent, 0, null);
  const replacement = play(left, 1, { type: "word-master", claim: true });
  assert.ok(projectBoard(replacement, 1).cards.every(card => card.identity));
  const rejoined = changeBoardMember(replacement, 0, "Mestre");
  assert.equal(play(rejoined, 0, { type: "word-team", team: "secondary" }), rejoined);
  assert.equal(projectBoard(rejoined, 0).viewer.exposed, true);
  assert.ok(projectBoard(rejoined, 0).cards.every(card => card.identity === null));
  assert.equal(guess(rejoined, indexOf(rejoined, rejoined.team), 0), rejoined);
  const newcomer = changeBoardMember(rejoined, 3, "Novata");
  assert.equal(projectBoard(newcomer, 3).viewer.exposed, false);
});

test("sinal transitório aparece para todos ao vivo sem expor identidades nem entrar no replay", () => {
  const state = clue(setup(), "unlimited");
  const next = play(state, 1, { type: "word-signal", turn: 1, cell: 3 });
  assert.deepEqual(next.history, state.history);
  assert.deepEqual(projectBoard(next, 0).cards[3].signals, [1]);
  for (const seat of [1, 2, null]) {
    const card = projectBoard(next, seat).cards[3];
    assert.deepEqual(card.signals, [1]);
    assert.equal(card.identity, null);
  }
  assert.deepEqual(codenamesDriver.project(next).cards[3].signals, []);
  assert.equal(authorizeBoard(next, 2, { game, type: "word-signal", turn: 1, cell: 3 }), false);
  assert.equal(authorizeBoard(next, 1, { game, type: "word-signal", turn: 2, cell: 3 }), false);
  assert.equal(gameCommandSchema.safeParse({ commandId: crypto.randomUUID(), expectedVersion: 2, action: { game, type: "word-master", claim: true, seat: 0 } }).success, false);
});

test("marcações coexistem por carta e sobrevivem à revelação de outra palavra", () => {
  let state = clue(setup(), "unlimited");
  const cell = indexOf(state, state.team);
  const another = state.cards.findIndex((card, index) => card.identity === state.team && index !== cell);
  const third = state.cards.findIndex((_, index) => index !== cell && index !== another);
  const legacy = structuredClone(state);
  delete legacy.players[1].signals;
  legacy.players[1].signal = cell;
  state = parseBoard(legacy);
  const agent = changeBoardMember(state, 3, "Novata");
  state = play(agent, 3, { type: "word-team", team: state.team });
  const signal = (seat, index) => { state = play(state, seat, { type: "word-signal", turn: 1, cell: index }); };
  const signals = index => projectBoard(state, 1).cards[index].signals;
  signal(1, another);
  signal(1, third);
  signal(3, another);
  assert.deepEqual(signals(cell), [1]);
  assert.deepEqual(signals(another), [1, 3]);
  signal(1, another);
  assert.deepEqual(signals(another), [3]);
  assert.deepEqual(signals(third), [1]);
  state = guess(state, cell);
  assert.deepEqual(signals(cell), []);
  assert.deepEqual(signals(another), [3]);
  assert.deepEqual(signals(third), [1]);
  state = play(state, 1, { type: "word-pass", turn: 1, guess: 1 });
  assert.ok(state.players.every(person => person.signals.length === 0));
});
