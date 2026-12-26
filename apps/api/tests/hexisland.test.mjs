import assert from "node:assert/strict";
import { test } from "node:test";
import { gameCommandSchema, gameFrameSchema } from "@croebet/shared";
import { emptyResources, legalSettlementVertices, legalSetupRoadEdges } from "@croebet/shared/hexisland";
import { hexislandDriver as driver } from "../dist/modules/games/hexisland/driver.js";
import { createGame } from "../dist/modules/games/hexisland/engine.js";
import { execute } from "../dist/modules/matches/execution.js";
import { listLobbies } from "../dist/modules/matches/service.js";

function fixture(privateSeed = 321) {
  const players = ["Ana", "Beto", "Caio"].map((name, seat) => ({ id: String(seat), name }));
  return { game: createGame({ boardSeed: 42, privateSeed, players }), kinds: players.map(() => "human"), discardWindow: 0, botMovesInTurn: 0, log: [] };
}

test("HEXISLAND in progress keeps the authenticated lobby directory valid", async () => {
  const hostId = "6ee316f5-8f02-4cb0-bee3-63565d4dc5fd";
  const state = fixture();
  state.game.turnNumber = 6;
  const running = {
    id: "00bc15af-5fa0-4d41-947d-d0cb0d5f6f10", owner_id: hostId, code: "112233AABBCC",
    game_slug: "hexisland", rules_version: 1, version: 1, capacity: 3, options: { mode: "hexisland" },
    bots: 0, only_bots: false, status: "playing", state,
  };
  const pool = { connect: async () => ({
    async query(sql) {
      if (sql.includes("from dixit_deck_cards")) return { rows: [{ count: 0 }] };
      return { rows: sql.includes("select m.*,coalesce(room.code,m.code)") ? [running] : [] };
    },
    release() {},
  }) };

  const directory = await listLobbies(pool, hostId);
  assert.equal(directory.testMatches.length, 1);
  assert.equal(directory.testMatches[0].code, running.code);
  assert.equal(directory.testMatches[0].round, 3);
  assert.equal(Object.hasOwn(directory.testMatches[0], "state"), false);
});

test("HEXISLAND separates public board generation, private draws and viewer hands", () => {
  const first = fixture();
  const second = fixture(322);
  assert.deepEqual(first.game.board, second.game.board);
  assert.notDeepEqual(first.game.devDeck, second.game.devDeck);
  first.game.players[0].devCards = ["victoryPoint"];
  first.game.players[0].resources.wood = 3;
  const publicView = driver.project(first);
  assert.equal(publicView.players[0].publicPoints, 0);
  assert.equal(publicView.viewer, null);
  for (const key of ["privateSeed", "rngCursor", "devDeck", "board"])
    assert.equal(Object.hasOwn(publicView, key), false);
  assert.ok(publicView.players.every(player => player.resources === null && player.devCards === null));
  assert.equal(driver.projectFor(first, 0).players[0].resources.wood, 3);
  assert.deepEqual(driver.projectFor(first, 0).players[0].devCards, ["victoryPoint"]);
  const replaced = driver.replace(first, 0);
  assert.equal(driver.projectFor(replaced, 0).players[0].devCards, null);
});

test("HEXISLAND starts through the common executor and archives only public frames", async () => {
  let state = fixture();
  for (let index = 0; index < 2 * state.game.players.length; index++) {
    const seat = state.game.turn;
    const vertex = legalSettlementVertices(state.game, String(seat), true)[0];
    const move = { type: "hexisland-move", move: { type: "buildSettlement", vertex } };
    assert.ok(driver.authorize(state, seat, move));
    assert.equal(driver.authorize(state, (seat + 1) % 3, move), false);
    const command = await driver.prepareCommand(null, "", state, seat, move);
    const result = execute(driver, state, state.game.version, command);
    assert.equal(result.frames.length, 1);
    assert.equal(gameFrameSchema.parse({ ...result.frames[0], action: driver.eventAction(command) }).state.viewer, null);
    state = result.state;
    const edge = legalSetupRoadEdges(state.game, vertex)[0];
    state = execute(driver, state, state.game.version, { type: "hexisland-resolved", seat, move: { type: "buildRoad", edge } }).state;
  }
  assert.equal(state.game.phase.type, "roll");
  assert.equal(state.game.turn, state.game.turnOrder[0]);
  assert.equal(Object.keys(state.game.buildings).length, 6);
  assert.equal(Object.keys(state.game.roads).length, 6);
});

test("HEXISLAND records public production by player and insufficient bank stock", () => {
  const initial = fixture();
  initial.game.phase = { type: "roll" };
  const command = { type: "hexisland-resolved", seat: initial.game.turn, move: { type: "rollDice" } };
  const empty = driver.apply(initial, command);
  assert.deepEqual(driver.project(empty).log.at(-1), { type: "production", gains: [], blocked: [] });

  const sheep = Object.values(initial.game.board.vertices).filter(vertex => vertex.hexes.includes("-2,1"));
  const brick = Object.values(initial.game.board.vertices).filter(vertex => vertex.hexes.includes("-1,-1"));
  initial.game.buildings[sheep[0].id] = { owner: "0", kind: "city" };
  initial.game.buildings[sheep[1].id] = { owner: "0", kind: "settlement" };
  initial.game.buildings[sheep[2].id] = { owner: "1", kind: "settlement" };
  initial.game.buildings[brick[0].id] = { owner: "1", kind: "settlement" };
  initial.game.buildings[brick[1].id] = { owner: "2", kind: "settlement" };
  initial.game.bank.brick = 1;
  initial.game.players[2].resources.brick = 18;

  const produced = driver.project(driver.apply(initial, command));
  assert.deepEqual(produced.log.at(-1), {
    type: "production",
    gains: [{ player: 0, resources: { ...emptyResources(), sheep: 3 } }, { player: 1, resources: { ...emptyResources(), sheep: 1 } }],
    blocked: ["brick"],
  });
  assert.ok(produced.players.every(player => player.resources === null));
});

test("HEXISLAND validates concurrent reactions against their discard or trade window", async () => {
  const initial = fixture();
  initial.game.phase = { type: "discard", pending: { 1: 4, 2: 4 } };
  initial.game.players[1].resources.wood = 8;
  initial.game.players[2].resources.brick = 8;
  initial.discardWindow = 9;
  const a = { type: "hexisland-move", move: { type: "discard", resources: { ...emptyResources(), wood: 4 } }, window: 9 };
  const b = { type: "hexisland-move", move: { type: "discard", resources: { ...emptyResources(), brick: 4 } }, window: 9 };
  assert.ok(driver.concurrentActions(a));
  assert.ok(driver.authorize(initial, 1, a));
  assert.equal(driver.authorize(initial, 1, { ...a, window: 8 }), false);
  const afterA = driver.apply(initial, await driver.prepareCommand(null, "", initial, 1, a));
  assert.ok(driver.authorize(afterA, 2, b));
  assert.equal(driver.authorize(afterA, 1, a), false);
  const afterB = driver.apply(afterA, await driver.prepareCommand(null, "", afterA, 2, b));
  assert.equal(afterB.game.phase.type, "moveRobber");
  assert.deepEqual(driver.project(afterB).log.slice(-2), [
    { type: "notice", player: 1, text: "fez o descarte" },
    { type: "notice", player: 2, text: "fez o descarte" },
  ]);

  const trade = fixture();
  trade.game.phase = { type: "main" };
  trade.game.trade = { id: 5, from: "0", to: ["1", "2"], responses: {}, give: emptyResources(), want: emptyResources() };
  const response = { type: "hexisland-move", move: { type: "respondTrade", accept: false }, window: 5 };
  assert.ok(driver.authorize(trade, 1, response));
  assert.equal(driver.authorize(trade, 1, { ...response, window: 4 }), false);
  const answered = driver.apply(trade, await driver.prepareCommand(null, "", trade, 1, response));
  assert.ok(driver.authorize(answered, 2, response));
  assert.equal(driver.authorize(answered, 1, response), false);
  assert.equal(gameCommandSchema.shape.action.safeParse({ type: "hexisland-resolved", seat: 0, move: response.move }).success, false);
});

test("HEXISLAND records a card purchase without identifying the card", () => {
  const initial = fixture();
  initial.log = ["Partida iniciada."];
  initial.game.phase = { type: "main" };
  const seat = initial.game.turn;
  initial.game.players[seat].resources = { ...emptyResources(), sheep: 1, wheat: 1, ore: 1 };
  const next = driver.apply(initial, { type: "hexisland-resolved", seat, move: { type: "buyDevCard" } });
  assert.equal(next.game.players[seat].devCardsNew.length, 1);
  assert.deepEqual(driver.project(next).log, ["Partida iniciada.", { type: "card", player: seat, card: null }]);
});

test("HEXISLAND difficulty changes bot placement and negotiation in the driver", () => {
  const initial = fixture();
  const seat = initial.game.turn;
  initial.kinds[seat] = "normal";
  const withLevel = (state, level, at = seat) => ({ ...state, difficulties: state.kinds.map((_, index) => index === at ? level : null) });
  const hard = driver.automatic(withLevel(initial, "hard"));
  assert.equal(hard.move.type, "buildSettlement");
  const easyPlacements = Array.from({ length: 20 }, (_, version) => {
    const state = { ...initial, game: { ...initial.game, version } };
    return driver.automatic(withLevel(state, "easy")).move.vertex;
  });
  assert.ok(easyPlacements.some(vertex => vertex !== hard.move.vertex));

  const negotiation = fixture();
  negotiation.kinds[1] = "normal";
  negotiation.game.turn = 0;
  negotiation.game.phase = { type: "main" };
  negotiation.game.players[0].devCards = Array(8).fill("victoryPoint");
  negotiation.game.players[1].resources.brick = 2;
  negotiation.game.trade = {
    id: 1, from: "0", to: ["1"], give: { ...emptyResources(), wheat: 2 },
    want: { ...emptyResources(), brick: 1 }, responses: {},
  };
  // Give the leader public points through settlements, so the hard bot refuses the deal.
  for (const vertex of Object.keys(negotiation.game.board.vertices).slice(0, 4))
    negotiation.game.buildings[vertex] = { owner: "0", kind: "city" };
  assert.deepEqual(driver.automatic(withLevel(negotiation, "hard", 1)).move, { type: "respondTrade", accept: false });
  assert.ok(Array.from({ length: 20 }, (_, version) => {
    const state = { ...negotiation, game: { ...negotiation.game, version } };
    return driver.automatic(withLevel(state, "easy", 1)).move.accept;
  }).some(Boolean));
});
