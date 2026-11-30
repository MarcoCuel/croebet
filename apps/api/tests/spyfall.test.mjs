import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createMatchSchema, gameCommandSchema, gameDefinitions, gameDefinitionForVersion, gameFrameSchema, gameOptionsForPlayers } from "@croebet/shared";
import { applySpyfall, automaticSignal, createSpyfall, detainedSeats, legalSignals, projectSpyfall } from "../dist/modules/games/spyfall/engine.js";
import { spyfallDriver } from "../dist/modules/games/spyfall/driver.js";
import { execute } from "../dist/modules/matches/execution.js";

const start = 1_000;
const setup = (count, mode = "standard") => ({
  setup: Array.from({ length: count }, (_, seat) => ({ name: `Pessoa ${seat + 1}`, kind: "human" })),
  options: { mode, phaseSeconds: "30" },
});
const makeState = (count = 3, mode = "standard") => createSpyfall(setup(count, mode), () => 0, start);
const send = (seat, transmission, signal) => ({ type: "signal-send", seat, transmission, signal });
const vote = (seat, target) => ({ type: "signal-vote", seat, target });

test("modos respeitam limites e dois infiltrados aparecem a partir de seis pessoas no Expandido", () => {
  const definition = gameDefinitions.spyfall;
  assert.equal(definition.developmentOnly, true);
  assert.equal(definition.croins, false);
  assert.equal(gameOptionsForPlayers(definition, definition.defaults, 9).mode, "investigation-expanded");
  const legacy = gameDefinitionForVersion("spyfall", 1);
  assert.equal(gameOptionsForPlayers(legacy, legacy.defaults, 9).mode, "extended");
  assert.throws(() => makeState(2), /ILLEGAL_ACTION/);
  assert.throws(() => makeState(9), /ILLEGAL_ACTION/);
  assert.throws(() => makeState(13, "extended"), /ILLEGAL_ACTION/);
  assert.equal(makeState(8).infiltrators.length, 1);
  assert.equal(makeState(5, "extended").infiltrators.length, 1);
  assert.equal(new Set(makeState(12, "extended").infiltrators).size, 2);
  const request = { requestId: randomUUID(), game: "spyfall", capacity: 3, options: definition.defaults };
  assert.equal(createMatchSchema.safeParse(request).success, true);
  assert.equal(createMatchSchema.safeParse({ ...request, capacity: 2 }).success, false);
  assert.equal(createMatchSchema.safeParse({ ...request, onlyBots: true, bots: 2 }).success, false);
  assert.equal(gameCommandSchema.safeParse({ commandId: randomUUID(), expectedVersion: 1, action: { type: "signal-expire" } }).success, false);
});

test("envios ficam lacrados até o fim da etapa e o protocolo pertence apenas à equipe", () => {
  const state = makeState();
  const [spy] = state.infiltrators;
  const crew = state.players.findIndex((_, seat) => seat !== spy);
  const action = send(crew, 1, state.protocol[0][0]);
  const next = applySpyfall(state, action, start);
  assert.equal(projectSpyfall(next, spy, start).briefing.protocol, null);
  assert.deepEqual(projectSpyfall(next, crew, start).briefing.protocol, state.protocol);
  assert.deepEqual(projectSpyfall(next, crew, start).legalActions, []);
  const publicView = projectSpyfall(next, null, start);
  assert.equal(publicView.briefing, null);
  assert.deepEqual(publicView.submissions, [crew]);
  assert.deepEqual(publicView.reports, []);
  assert.equal(publicView.verdict, null);
  const frame = execute(spyfallDriver, { ...state, deadline: Date.now() + 30_000 }, 1, action).frames[0];
  const event = gameFrameSchema.parse({ ...frame, action: spyfallDriver.eventAction(frame.action) });
  assert.deepEqual(event.action, { type: "step" });
  assert.equal(event.state.briefing, null);
  assert.deepEqual(event.state.legalActions, []);
  const replaced = spyfallDriver.replace(next, crew);
  assert.equal(projectSpyfall(replaced, crew, start).briefing, null);
});

test("limite da fase rejeita envio tardio e o cronômetro avança com faltas", () => {
  let state = makeState();
  const action = send(0, 1, state.protocol[0][0]);
  assert.throws(() => applySpyfall(state, { type: "signal-expire" }, state.deadline - 1), /ILLEGAL_ACTION/);
  state = applySpyfall(state, action, state.deadline - 1);
  assert.throws(() => applySpyfall(state, action, start), /ILLEGAL_ACTION/);
  assert.deepEqual(legalSignals(state, 1, state.deadline), []);
  const deadline = state.deadline;
  const expired = automaticSignal(state, () => 0, deadline);
  state = applySpyfall(state, expired, deadline);
  assert.equal(state.round, 2);
  assert.equal(state.deadline, deadline + 30_000);
  assert.deepEqual(state.reports[0], { transmission: 1, signals: [action.signal, null, null], delivered: false });
  assert.throws(() => applySpyfall(state, action, deadline), /ILLEGAL_ACTION/);
  assert.throws(() => applySpyfall(state, send(0, 2, action.signal), deadline), /ILLEGAL_ACTION/);
});

test("votação resolve empates no corte, aceita abstenção e concede os cinco pontos da partida", () => {
  assert.deepEqual(detainedSeats([2, 2, 1], 1), []);
  assert.deepEqual(detainedSeats([2, 2, 1], 2), [0, 1]);
  assert.deepEqual(detainedSeats([3, 2, 2, 0], 2), [0]);
  assert.deepEqual(detainedSeats([0, 0, 0], 2), []);
  let state = makeState(6, "extended");
  state.protocol = [["wave", "beam"], ["pulse", "beam"], ["echo", "beam"]];
  for (const [index, signal] of ["wave", "pulse", "echo"].entries()) {
    for (const seat of state.players.keys()) {
      state = applySpyfall(state, send(seat, index + 1, signal), start);
    }
  }
  const [a, b] = state.infiltrators;
  const crew = state.players.flatMap((_, seat) => state.infiltrators.includes(seat) ? [] : [seat]);
  assert.equal(state.stage, "ballot");
  assert.throws(() => applySpyfall(state, vote(a, a), start), /ILLEGAL_ACTION/);
  let tally = applySpyfall(state, vote(a, null), start);
  tally = applySpyfall(tally, vote(b, null), start);
  for (const [index, seat] of crew.entries()) tally = applySpyfall(tally, vote(seat, index < 2 ? a : b), start);
  assert.equal(tally.stage, "result");
  assert.equal(tally.verdict.crew, 5);
  assert.equal(tally.verdict.infiltrators, 0);
  assert.deepEqual(tally.verdict.winners, crew);
  assert.deepEqual(projectSpyfall(tally, a, start).briefing, null);
  const noVotes = applySpyfall(state, { type: "signal-expire" }, state.deadline);
  assert.equal(noVotes.verdict.crew, 3);
  assert.equal(noVotes.verdict.infiltrators, 2);
  assert.equal(noVotes.verdict.winningFaction, "crew");
});

test("uma transmissão entregue não compensa a fuga dos infiltrados", () => {
  let state = makeState();
  for (const seat of state.players.keys()) {
    state = applySpyfall(state, send(seat, 1, state.protocol[0][0]), start);
  }
  for (let index = 0; index < 2; index++) {
    state = applySpyfall(state, { type: "signal-expire" }, state.deadline);
  }
  const final = applySpyfall(state, { type: "signal-expire" }, state.deadline);
  assert.equal(final.verdict.crew, 1);
  assert.equal(final.verdict.infiltrators, 4);
  assert.deepEqual(final.verdict.winners, state.infiltrators);
});
