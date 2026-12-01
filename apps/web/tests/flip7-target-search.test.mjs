import assert from "node:assert/strict";
import { test } from "node:test";
import { matchingTargets, targetQuery } from "../features/games/player-target-search.ts";

test("assento composto válido é preservado e assento inexistente usa o último dígito", () => {
  assert.equal(targetQuery("1", 8), "1");
  assert.equal(targetQuery("12", 8), "2");
  assert.equal(targetQuery("12", 12), "12");
  assert.equal(targetQuery("17", 12), "7");
});

test("a busca encontra homônimos sem acento e permite distingui-los por usuário ou assento", () => {
  const players = [
    { seat: 1, name: "Ágata", username: "agata.sul" },
    { seat: 2, name: "Ágata", username: "agata.norte" },
    { seat: 11, name: "Dani" },
  ];
  assert.deepEqual(matchingTargets("agata", players), players.slice(0, 2));
  assert.deepEqual(matchingTargets("@agata.n", players), [players[1]]);
  assert.deepEqual(matchingTargets("12", players), [players[2]]);
  assert.deepEqual(matchingTargets("1", players), []);
});
