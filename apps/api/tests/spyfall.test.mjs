import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { gameDriver } from "../dist/modules/games/registry.js";
import { applySpyfallTable } from "../dist/modules/games/spyfall/table.js";
import { getRoomSync } from "../dist/modules/matches/service.js";
import { spyfallTableViewSchema } from "@croebet/shared";
import { spyfallCatalog } from "./fixtures/spyfall.mjs";

const driver = gameDriver("spyfall");
const content = spyfallCatalog(30);
const create = (size = 4, mode = "investigation") => driver.create({
  options: { mode, minutes: "3" },
  content,
  setup: Array.from({ length: size }, (_, seat) => ({ name: `Pessoa ${seat}`, kind: "human" })),
});
const clock = (control) => ({ type: "spyfall-control", control });
const accuse = (seat, target) => ({ type: "spyfall-accuse", seat, target });
const vote = (state, seat, yes) => ({ type: "spyfall-vote", seat, ballot: state.ballot.id, yes });
const revealSpy = seat => ({ type: "spyfall-reveal-spy", seat });
const guess = (seat, location) => ({ type: "spyfall-guess", seat, location });
const timeout = { type: "spyfall-timeout" };

test("sorteio usa o catálogo informado e preserva capacidades e visões privadas", () => {
  assert.throws(() => driver.create({ options: { mode: "investigation" }, setup: create(3).players, content: [] }));
  for (const [count, mode, spies] of [[3, "investigation", 1], [8, "investigation", 1], [5, "investigation-expanded", 1], [6, "investigation-expanded", 2], [12, "investigation-expanded", 2]]) {
    const state = create(count, mode);
    const view = spyfallTableViewSchema.parse(driver.project(state));
    assert.deepEqual(view.locations, content.map(place => place.name));
    assert.equal(view.identity, null);
    assert.equal(view.reveal, null);
    assert.equal(view.clock.remaining, 180000);
    assert.equal(state.roles.filter(role => role === null).length, spies);
    state.roles.forEach((role, seat) => {
      const projection = driver.projectFor(state, seat);
      assert.deepEqual(projection.identity, role === null ? { spy: true, seat } : { spy: false, seat, role, location: view.locations[state.location] });
      assert.equal(projection.reveal, null);
    });
  }
  assert.throws(() => create(9));
});

test("catálogo alterado preserva a partida iniciada e a revanche exclui o local anterior pelo ID", () => {
  const original = create(3);
  const saved = { ...original, locationCards: original.locationCards.map(place => ({ ...place, category: "Lazer" })) };
  assert.deepEqual(driver.parse(saved).locationCards, original.locationCards);
  const previous = { ...original };
  assert.throws(() => driver.parse({ ...previous, locationCards: undefined }));
  const oldView = driver.project(driver.parse(previous));
  const places = oldView.locationCards.map(({ id, name, imageUrl }) => ({ id, name, imageUrl }));
  const picked = places[previous.location];
  const other = places.find(place => place.id !== picked.id);
  const content = [
    { ...picked, name: "Local renomeado", active: true, version: 2, identities: ["atendente"] },
    { ...other, active: true, version: 1, identities: ["visitante"] },
  ];
  const next = driver.create({ options: { mode: "investigation" }, setup: previous.players,
    previous: { state: previous, seats: [0, 1, 2] }, content });
  // The driver setup accepts name and kind; player elimination flags are reset at creation.
  assert.equal(next.locationCards[next.location].id, other.id);
  assert.deepEqual(next.roles.filter(Boolean), ["visitante", "visitante"]);
  const view = driver.project(next);
  assert.equal(view.identity, null);
  assert.ok(view.locationCards.every(place => !("identities" in place)));
  const now = Date.now();
  const running = applySpyfallTable(next, clock("start-timer"), now);
  const guessing = applySpyfallTable(running, revealSpy(next.roles.indexOf(null)), now);
  assert.throws(() => applySpyfallTable(guessing, guess(next.roles.indexOf(null), 2), now), /ILLEGAL_ACTION/);
  assert.equal(driver.project(driver.parse(previous)).locations[previous.location], picked.name);
});

test("acusação pausa o relógio, rejeita duplicatas e resolve a maioria imediatamente", () => {
  const now = Date.now();
  let state = create(6, "investigation-expanded");
  state.roles = ["guia", "visitante", "guia", "guia", null, null];
  state = applySpyfallTable(state, clock("start-timer"), now);
  const guessing = applySpyfallTable(state, revealSpy(4), now + 1000);
  assert.throws(() => applySpyfallTable(guessing, revealSpy(5), now + 1000), /ILLEGAL_ACTION/);
  const incorrect = (state.location + 1) % state.locationCards.length;
  const continued = applySpyfallTable(guessing, guess(4, incorrect), now + 2000);
  assert.equal(continued.result, null);
  assert.equal(continued.players[4].eliminated, true);
  assert.equal(driver.project(continued).guessingSeat, undefined);
  assert.equal(continued.deadline, now + 181000);
  state = applySpyfallTable(state, accuse(0, 4), now + 1000);
  assert.equal(state.remaining, 179000);
  assert.equal(state.deadline, null);
  assert.equal(state.ballot.deadline, now + 21000);
  assert.equal(driver.project(state).ballot.submitted, 1);
  assert.equal("votes" in driver.project(state).ballot, false);
  assert.throws(() => applySpyfallTable(state, vote(state, 4, true), now + 1000), /ILLEGAL_ACTION/);
  assert.throws(() => applySpyfallTable(state, vote(state, 0, true), now + 1000), /ILLEGAL_ACTION/);
  const second = vote(state, 2, true);
  state = applySpyfallTable(state, vote(state, 1, true), now + 2000);
  state = applySpyfallTable(state, second, now + 3000);
  assert.equal(state.ballot, null);
  assert.equal(state.deadline, now + 182000);
  assert.equal(state.players[4].eliminated, true);
  assert.equal(state.result, null);
  assert.throws(() => applySpyfallTable(state, accuse(0, 5), now + 3001), /ILLEGAL_ACTION/);
  assert.throws(() => applySpyfallTable(state, second, now + 3001), /ILLEGAL_ACTION/);
  state = applySpyfallTable(state, revealSpy(5), now + 3500);
  state = applySpyfallTable(state, guess(5, (state.location + 1) % 30), now + 3500);
  assert.deepEqual(state.result, { winner: "agents", reason: "all-spies-out", points: [2, 1, 1, 1, 0, 0] });
  assert.deepEqual(driver.outcome(state).winners, [0, 1, 2, 3]);
});

test("voto rejeita cedo quando a maioria fica impossível ou no prazo por abstenção", () => {
  const now = Date.now();
  let state = applySpyfallTable(create(), clock("start-timer"), now);
  state = applySpyfallTable(state, accuse(0, 1), now);
  const resolved = applySpyfallTable(state, timeout, now + 20000);
  assert.equal(resolved.ballot, null);
  assert.equal(resolved.remaining, 180000);
  assert.equal(resolved.deadline, now + 200000);
  assert.match(resolved.log.at(-1), /rejeitada/);
  state = applySpyfallTable(state, vote(state, 2, false), now + 10);
  state = applySpyfallTable(state, vote(state, 3, false), now + 20);
  assert.equal(state.ballot, null);
  assert.equal(state.deadline, now + 180020);
});

test("condenar um civil encerra a partida com quatro pontos para o espião", () => {
  const now = Date.now();
  let state = create();
  state.roles = ["guia", "guia", null, "guia"];
  state = applySpyfallTable(state, clock("start-timer"), now);
  state = applySpyfallTable(state, accuse(0, 1), now);
  state = applySpyfallTable(state, vote(state, 2, true), now);
  assert.deepEqual(state.result, { winner: "spies", reason: "civilian-convicted", points: [0, 0, 4, 0] });
  assert.equal(state.ballot, null);
  assert.equal(state.status, "stopped");
  assert.deepEqual(driver.summarize(driver.project(state)).map(player => player.score), [0, 0, 4, 0]);
});

test("modo expandido bonifica autores de acusações corretas uma única vez e pontua os dois espiões quando a equipe vence", () => {
  const now = Date.now();
  let state = create(6, "investigation-expanded");
  state.roles = ["guia", "guia", "guia", "guia", null, null];
  state = applySpyfallTable(state, clock("start-timer"), now);
  state = applySpyfallTable(state, accuse(0, 4), now);
  state = applySpyfallTable(state, vote(state, 1, true), now);
  state = applySpyfallTable(state, vote(state, 2, true), now);
  const publicState = driver.project(state);
  assert.equal(publicState.reveal, null);
  assert.equal("correctAccusers" in publicState, false);
  const spyWin = applySpyfallTable(applySpyfallTable(state, revealSpy(5), now), guess(5, state.location), now);
  assert.deepEqual(spyWin.result.points, [0, 0, 0, 0, 4, 4]);
  assert.deepEqual(driver.outcome(spyWin).winners, [4, 5]);
  assert.deepEqual(applySpyfallTable(state, timeout, now + 180000).result.points, [0, 0, 0, 0, 2, 2]);
  for (const accuser of [0, 1]) {
    let second = applySpyfallTable(state, accuse(accuser, 5), now + 10000);
    second = applySpyfallTable(second, vote(second, 2, true), now + 10000);
    second = applySpyfallTable(second, vote(second, 3, true), now + 10000);
    assert.deepEqual(second.result.points, [2, accuser === 1 ? 2 : 1, 1, 1, 0, 0]);
  }
});

test("palpite correto, expiração e cancelamento produzem um único resultado", () => {
  const now = Date.now();
  const state = applySpyfallTable(create(), clock("start-timer"), now);
  const spy = state.roles.indexOf(null);
  assert.throws(() => applySpyfallTable(state, revealSpy((spy + 1) % 4), now), /ILLEGAL_ACTION/);
  assert.throws(() => applySpyfallTable(state, guess(spy, state.location), now), /ILLEGAL_ACTION/);
  const guessing = applySpyfallTable(state, revealSpy(spy), now + 1000);
  const restored = driver.parse(JSON.parse(JSON.stringify(guessing)));
  const projection = spyfallTableViewSchema.parse(driver.project(restored));
  assert.equal(projection.guessingSeat, spy);
  assert.equal(projection.clock.remaining, 179000);
  assert.equal(projection.clock.status, "paused");
  assert.equal(projection.clock.deadline, null);
  assert.equal(projection.identity, null);
  assert.equal(projection.reveal, null);
  assert.equal(driver.automatic(restored), null);
  const others = [clock("resume-timer"), clock("cancel"), accuse((spy + 1) % 4, spy),
    revealSpy(spy), guess((spy + 1) % 4, state.location), { type: "spyfall-transfer", target: (spy + 1) % 4 }, timeout];
  for (const action of others) assert.throws(() => applySpyfallTable(restored, action, now + 180000), /ILLEGAL_ACTION/);
  const finished = applySpyfallTable(restored, guess(spy, state.location), now + 180000);
  assert.equal(driver.project(finished).guessingSeat, undefined);
  assert.equal(driver.project(finished).reveal.points[spy], 4);
  assert.deepEqual(driver.outcome(finished).winners, [spy]);
  assert.throws(() => applySpyfallTable(finished, clock("cancel"), now), /ILLEGAL_ACTION/);
  const expired = applySpyfallTable(state, timeout, now + 180000);
  assert.equal(expired.result.reason, "time");
  assert.equal(expired.result.points[spy], 2);
  const canceled = applySpyfallTable(state, clock("cancel"), now);
  assert.deepEqual(driver.outcome(canceled).winners, []);
  assert.equal(driver.project(canceled).reveal.reason, "canceled");
  assert.equal(driver.project(canceled).reveal.points, undefined);
});

test("uma votação aberta é resolvida antes do resultado por tempo", () => {
  const now = Date.now();
  let state = create();
  state.roles = ["guia", "guia", null, "guia"];
  state = applySpyfallTable(state, clock("start-timer"), now);
  state = applySpyfallTable(state, accuse(0, 2), now + 179999);
  state.remaining = 0;
  const expiredAt = state.ballot.deadline;
  assert.equal(state.result, null);
  assert.equal(applySpyfallTable(state, vote(state, 1, true), expiredAt - 1).result.winner, "agents");
  assert.equal(applySpyfallTable(state, timeout, expiredAt).result.winner, "spies");
});

test("snapshot de reconexão restringe vagas locais e preserva a carta pessoal em outro aparelho", async () => {
  const host = randomUUID();
  const remote = randomUUID();
  const row = {
    id: randomUUID(), code: "ABCDEF123456", game_slug: "spyfall", rules_version: driver.rulesVersion,
    version: 3, status: "playing", development: true, capacity: 3, owner_id: host, options: { mode: "investigation" },
    bots: 0, only_bots: false, entry_amount: "0", state: create(3),
  };
  row.state.roles = ["guia", null, "visitante"];
  const now = Date.now();
  row.state = applySpyfallTable(applySpyfallTable(row.state, clock("start-timer"), now), revealSpy(1), now);
  const people = [host, randomUUID(), remote].map((userId, seat) => ({
    match_id: row.id, user_id: userId, username: "", display_name: `Pessoa ${seat}`, avatar_key: null, seat,
    ...(seat === 1 && { local_controller_id: host }),
  }));
  const client = {
    release() {},
    async query(sql, params) {
      if (sql.startsWith("select * from game_matches where code=")) return { rows: [row] };
      if (sql.startsWith("select p.match_id")) return { rows: people };
      if (sql.startsWith("select 1 where")) return { rows: [{}] };
      if (sql.startsWith("select seat from game_match_players")) {
        return { rows: params[1] === host && params[2] === "device-with-local-seat" ? [{ seat: 1 }] : [] };
      }
      return { rows: [] };
    },
  };
  const pool = { connect: async () => client };
  const sameDevice = await getRoomSync(pool, host, row.code, 2, "device-with-local-seat");
  assert.equal(sameDevice.reset, true);
  assert.deepEqual(sameDevice.frames, []);
  assert.equal(sameDevice.room.state.identity, null);
  assert.deepEqual(sameDevice.room.state.localSeats, [1]);
  assert.equal(sameDevice.room.state.guessingSeat, 1);
  assert.equal("local_session_hash" in sameDevice.room.participants[1], false);

  const anotherDevice = await getRoomSync(pool, host, row.code, 2, "different-device");
  assert.equal(anotherDevice.room.state.identity.seat, 0);
  assert.equal(anotherDevice.room.state.localSeats, undefined);
  assert.equal(anotherDevice.room.state.guessingSeat, 1);
  const remoteView = await getRoomSync(pool, remote, row.code, 2, "remote-device");
  assert.equal(remoteView.room.state.identity.seat, 2);
  assert.equal(remoteView.room.state.localSeats, undefined);
  assert.equal(remoteView.room.state.guessingSeat, 1);
  assert.equal(remoteView.room.state.clock.status, "paused");
  assert.equal(remoteView.room.state.reveal, null);
});
