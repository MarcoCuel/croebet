import { test } from "node:test";
import assert from "node:assert/strict";
import { standardDecision, standardLogLength } from "../features/games/standard-decision.ts";

test("decisão padrão pertence à vaga com ações legais", () => {
  assert.deepEqual(standardDecision({ phase: "playing", round: 2, turn: 1, log: [1, 2, 3], legalActions: [{ type: "draw" }] }), { seat: 1, key: "2:1:3:1" });
  assert.equal(standardDecision({ phase: "summary", round: 2, turn: 1, legalActions: [{}] }), null);
  assert.equal(standardDecision({ phase: "playing", round: 2, turn: 1, legalActions: [] }), null);
  assert.equal(standardDecision({ phase: "playing", round: 2, legalActions: [{}] }), null);
  assert.equal(standardDecision(null), null);
});

test("inspeção privada usa quem está decidindo, não o turno", () => {
  assert.deepEqual(standardDecision({ phase: "playing", round: 3, turn: 2, log: [], legalActions: [{ type: "continue" }], inspection: { controller: 0 } }), { seat: 0, key: "3:0:0:1" });
});

test("Coup sinaliza todas as reações elegíveis uma vez por janela", () => {
  const state = { game: "coup", phase: "claim", round: 4, step: 17, turn: 1, winners: [], log: [], heading: "Reagir",
    board: [], images: [], locations: [], notes: [], hand: [], deadline: 20_000, players: [],
    choices: [{ key: "pass@4/claim", label: "Aceitar" }] };
  const decision = { seat: 2, key: "4/claim" };
  assert.deepEqual(standardDecision(state, 2), decision);
  assert.deepEqual(standardDecision({ ...state, step: 18, turn: 3 }, 2), decision);
  assert.equal(standardDecision({ ...state, choices: [] }, 2), null);
  const block = { ...state, phase: "challenge-block", choices: [{ key: "challenge@4/challenge-block", label: "Desafiar" }] };
  assert.deepEqual(standardDecision(block, 2), { seat: 2, key: "4/challenge-block" });
});

test("log público mede a chegada de novas jogadas", () => {
  assert.equal(standardLogLength({ log: [1, 2] }), 2);
  assert.equal(standardLogLength({}), 0);
  assert.equal(standardLogLength(null), 0);
});

test("Spyfall não pede vez durante conversa e notifica cada votante uma vez por acusação", () => {
  const state = {
    game: "spyfall", phase: "discuss", round: 1, step: 0, turn: 0, winners: [], log: [], heading: "Conversa",
    board: [], images: [], locations: [], notes: [], hand: [], choices: [{ key: "pause", label: "Pausar" }], deadline: 1000,
    players: [], investigation: { totalRounds: 5, remaining: 1000, serverNow: 1, paused: false, accused: null, submitted: [], eligible: 0, expanded: false },
  };
  assert.equal(standardDecision(state, 2), null);
  const voting = { ...state, phase: "vote", choices: [{ key: "vote:1:2:yes", label: "Concordo" }] };
  assert.deepEqual(standardDecision(voting, 2), { seat: 2, key: "vote:1:2" });
  assert.deepEqual(standardDecision({ ...voting, step: 9, turn: 1 }, 2), { seat: 2, key: "vote:1:2" });
  assert.equal(standardDecision({ ...voting, choices: [] }, 2), null);
});
