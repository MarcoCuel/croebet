import { imageDeck } from "./fixtures/dixit.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { gameDriver as currentGameDriver } from "../dist/modules/games/registry.js";
import { socialIds, socialSettings, gameDefinitions, coupCardRole, socialViewSchema } from "@croebet/shared";
const gameDriver = currentGameDriver;
function setup(id, n = socialSettings[id].min, options = gameDefinitions[id].defaults) {
  return gameDriver(id).create(
    {
      setup: Array.from({ length: n }, (_, i) => ({
        name: "Pessoa " + i,
        kind: "human",
      })),
      options,
      ...(id === "dixit" && { content: imageDeck() }),
    },
    "Pessoa 0",
  );
}
function act(s, id, key, seat = s.turn, text) {
  const d = gameDriver(id),
    a = {
      type: "social-choice",
      game: id,
      seat,
      key: id === "coup" ? d.projectFor(s, seat).choices.find(choice => choice.key.split("@", 1)[0] === key)?.key ?? key : key,
      ...(text ? { text } : {}),
    };
  assert.ok(d.authorize(s, seat, a), key);
  return d.apply(s, a);
}
function automaticCoup(state, key) {
  const driver = gameDriver("coup");
  const saved = driver.parse(JSON.parse(JSON.stringify(state)));
  const action = { type: "social-choice", game: "coup", seat: state.turn, key };
  assert.deepEqual(driver.projectFor(saved, state.turn).choices, []);
  assert.equal(driver.decisionFor(saved, state.turn), null);
  assert.deepEqual(driver.automatic(saved), action);
  assert.equal(driver.authorize(saved, state.turn, action), false);
  return driver.apply(saved, action);
}
for (const id of socialIds)
  test(
    id +
      " preserva sigilo e recusa comandos cruzados em toda a faixa de jogadores",
    () => {
      const d = gameDriver(id);
      for (let n = socialSettings[id].min; n <= gameDefinitions[id].maxPlayers(gameDefinitions[id].defaults); n++) {
        const s = setup(id, n),
          v = d.project(s);
        assert.deepEqual(v.notes, []);
        assert.deepEqual(v.hand, []);
        assert.deepEqual(v.choices, []);
        const a = d.projectFor(s, s.turn).choices[0];
        assert.ok(a);
        for (const other of socialIds.filter((i) => i !== id))
          assert.equal(
            d.authorize(s, s.turn, {
              type: "social-choice",
              game: other,
              seat: s.turn,
              key: a.key,
            }),
            false,
          );
        assert.deepEqual(d.eventAction(a), { type: "step" });
      }
    },
  );
for (const [count, copies] of [[2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [7, 4], [8, 4], [9, 5], [10, 5]]) {
  test(`Coup: distribui duas influências e conclui a partida de ${count} bots`, () => {
    const driver = gameDriver("coup");
    let state = setup("coup", count);
    assert.deepEqual(state.hands.map(hand => hand.length), Array(count).fill(2));
    assert.deepEqual(state.coins, count === 2 ? [1, 2] : Array(count).fill(2));
    assert.equal(state.deck.length, 5 * copies - 2 * count);
    assert.deepEqual(state.log, [`O baralho tem ${copies} cartas de cada personagem (${5 * copies} no total).`]);
    const expectedCards = ["Assassino", "Capitão", "Condessa", "Duque", "Embaixador"].flatMap(role => Array(copies).fill(role));
    for (const seat of state.players.keys()) {
      assert.deepEqual(socialViewSchema.parse(driver.projectFor(state, seat)).coup.ownHand, state.hands[seat]);
      state = driver.replace(state, seat);
    }
    for (let step = 0; step < 2000; step++) {
      const frame = socialViewSchema.parse(driver.project(state));
      assert.equal(frame.coup.seats.length, count);
      assert.equal(frame.coup.deckCount, state.deck.length);
      assert.deepEqual(frame.coup.ownHand, []);
      assert.deepEqual([...state.deck, ...state.hands.flat(), ...state.shown.flat()].sort(), expectedCards);
      if (driver.finished(state)) break;
      const action = driver.automatic(state);
      assert.ok(action);
      state = driver.apply(state, action);
    }
    assert.equal(state.phase, "over");
    assert.deepEqual(state.players.flatMap((player, seat) => player.active ? [seat] : []), state.winners);
    assert.equal(state.winners.length, 1);
    assert.deepEqual(state.players.map(player => player.placement).sort((a, b) => a - b), Array.from({ length: count }, (_, index) => index + 1));
    assert.equal(state.players[state.winners[0]].placement, 1);
    assert.equal(state.eliminations.length, count - 1);
    state.eliminations.slice().reverse().forEach((seat, index) => assert.equal(state.players[seat].placement, index + 2));
  });
}

test("Coup: as variantes distribuem até quatro artes por personagem e preservam o sigilo", () => {
  const driver = gameDriver("coup");
  const roles = ["Assassino", "Capitão", "Condessa", "Duque", "Embaixador"];
  for (const [seats, variants] of [[2, [1, 2, 3]], [7, [1, 2, 3, 4]], [10, [1, 1, 2, 3, 4]]]) {
    const state = setup("coup", seats, { mode: "social", variantCards: true });
    const saved = driver.parse(JSON.parse(JSON.stringify(state)));
    assert.deepEqual(saved, state);
    const cards = [...saved.deck, ...saved.hands.flat()];
    for (const role of roles) {
      const arts = cards.filter(card => coupCardRole(card) === role)
        .map(card => typeof card === "string" ? 1 : card.variant);
      assert.deepEqual(arts.sort(), variants);
    }
    const spectator = socialViewSchema.parse(driver.project(saved));
    assert.deepEqual(spectator.coup.ownHand, []);
    assert.ok(spectator.coup.seats.every(seat => seat.revealed.length === 0));
    const player = socialViewSchema.parse(driver.projectFor(saved, 0));
    assert.deepEqual(player.coup.ownHand, saved.hands[0]);
  }
});

test("Coup: perdas e provas preservam a variante pública no histórico", () => {
  const driver = gameDriver("coup");
  const state = setup("coup", 7, { mode: "social", variantCards: true });
  state.hands[0] = [{ role: "Duque", variant: 4 }, "Condessa"];
  state.hands[1] = [{ role: "Capitão", variant: 3 }, "Assassino"];
  const declared = act(state, "coup", "tax", 0);
  assert.ok(!declared.log.some(message => message.includes("variante")));
  const challenged = act(declared, "coup", "challenge", 1);
  const proved = act(challenged, "coup", "prove:0", 0);
  assert.ok(proved.log.includes("Pessoa 0 venceu o desafio de Pessoa 1 e trocou a carta que mostrou: Duque · variante 4."));
  const lost = act(proved, "coup", "card:0", 1);
  const view = socialViewSchema.parse(driver.project(lost));
  assert.deepEqual(view.coup.seats[1].revealed, [{ role: "Capitão", variant: 3 }]);
  assert.ok(view.log.includes("Pessoa 1 perdeu uma influência: Capitão · variante 3."));
});

test("Coup: recusa uma partida com onze jogadores", () => {
  assert.throws(() => setup("coup", 11), /Quantidade de jogadores inválida/);
});

test("Coup: o bot usa o Duque e mira quem pode dar Golpe ou ser eliminado", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup", 6), 0);
  state.hands[0] = ["Duque", "Condessa"];
  assert.equal(driver.automatic(state).key, "tax");

  state.coins[0] = 7;
  state.coins[3] = 7;
  state.shown[3].push(state.hands[3].pop());
  assert.equal(driver.automatic(state).key, "coup:3");
});

test("Coup: o bot dá menos valor a repetir um roubo contra quem bloqueou", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup", 4), 0);
  state.hands[0] = ["Capitão", "Condessa"];
  state.coins[1] = 7;
  assert.equal(driver.automatic(state).key, "steal:1");

  state.botHistory = [{ round: 1, seat: 1, role: "Embaixador", kind: "block" }];
  assert.notEqual(driver.automatic(state).key, "steal:1");
});

test("Coup: o bot junta moedas após um Assassinato bloqueado no duelo final", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup"), 0);
  state.hands = [["Assassino"], ["Condessa"]];
  state.shown = [["Duque"], ["Embaixador"]];
  state.coins[0] = 4;
  assert.equal(driver.automatic(state).key, "kill:1");

  state.botHistory = [{ round: 1, seat: 1, role: "Condessa", kind: "block" }];
  assert.match(driver.automatic(state).key, /^(income|aid|tax)$/);
});

test("Coup: o bot blefa Duque para travar a Ajuda externa que habilita o Golpe decisivo", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup", 3), 1);
  state.players[2].active = false;
  state.hands = [["Capitão", "Embaixador"], ["Assassino"], []];
  state.shown = [[], ["Duque"], ["Duque", "Condessa"]];
  state.coins = [5, 2, 0];
  const aid = snapshot => {
    const pending = act(snapshot, "coup", "aid");
    return driver.apply(pending, driver.automatic(pending));
  };

  assert.equal(aid(state).blockRole, "Duque");
  assert.equal(aid({ ...state, coins: [4, 2, 0] }).coins[0], 6);
  assert.equal(aid({ ...state, shown: [[], ["Duque"], ["Duque", "Duque"]] }).coins[0], 7);
});

test("Coup: o bot contesta o Imposto decisivo se não puder vencer com seu próprio Golpe", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup"), 1);
  state.hands = [["Duque"], ["Assassino"]];
  state.shown = [["Embaixador"], ["Capitão"]];
  state.coins = [4, 2];
  const tax = snapshot => {
    const pending = act(snapshot, "coup", "tax");
    return driver.apply(pending, driver.automatic(pending));
  };

  assert.deepEqual(tax(state).challenge, { challenger: 1, counter: false });
  assert.equal(tax({ ...state, coins: [4, 7] }).coins[0], 7);
  assert.equal(tax({ ...state, coins: [3, 2] }).coins[0], 6);
});

test("Coup: o bot só repete o Roubo bloqueado se for preciso impedir o Golpe no duelo", () => {
  const driver = gameDriver("coup");
  const state = setup("coup");
  state.hands = [["Capitão"], ["Embaixador", "Duque"]];
  state.shown = [["Assassino"], []];
  state.coins = [5, 6];
  state.botHistory = [{ round: 1, seat: 1, role: "Embaixador", kind: "block" }];
  assert.notEqual(driver.automatic(driver.replace(state, 0)).key, "steal:1");

  state.coins[1] = 7;
  assert.equal(driver.automatic(driver.replace(state, 0)).key, "steal:1");
  const pending = act(act(state, "coup", "steal:1"), "coup", "block:Embaixador");
  const blocked = driver.replace(pending, 0);
  assert.deepEqual(driver.apply(blocked, driver.automatic(blocked)).challenge, { challenger: 0, counter: true });
});

test("Coup: o bot bloqueia com sua Condessa e duvida quando todas as cópias são conhecidas", () => {
  const driver = gameDriver("coup");
  const state = driver.replace(setup("coup", 4), 1);
  state.hands[0] = ["Assassino", "Capitão"];
  state.hands[1] = ["Duque", "Condessa"];
  state.coins[0] = 3;
  state.shown[2].push("Duque");
  state.shown[3].push("Duque");
  state.hands[2] = ["Embaixador"];
  state.hands[3] = ["Assassino"];

  const assassination = act(state, "coup", "kill:1");
  const defended = driver.apply(assassination, driver.automatic(assassination));
  assert.equal(defended.defense, "Condessa");
  const blocked = act(act(defended, "coup", "pass", 2), "coup", "pass", 3);
  assert.deepEqual(blocked.botHistory, [{ round: 1, seat: 1, role: "Condessa", kind: "block" }]);

  const tax = act(state, "coup", "tax");
  const challenged = driver.apply(tax, driver.automatic(tax));
  assert.deepEqual(challenged.challenge, { challenger: 1, counter: false });
});

test("Coup: o bot lembra uma concessão recente contra o mesmo jogador", () => {
  const driver = gameDriver("coup");
  const state = setup("coup", 3);
  state.hands = [["Condessa", "Assassino"], ["Duque", "Assassino"], ["Embaixador", "Duque"]];
  let turn = act(state, "coup", "steal:2");
  turn = act(turn, "coup", "challenge", 2);
  turn = act(turn, "coup", "card:0");
  assert.deepEqual(turn.botHistory, [{ round: 1, seat: 0, role: "Capitão", kind: "concession" }]);
  turn = act(act(turn, "coup", "income"), "coup", "income");
  turn = driver.replace(driver.parse(JSON.parse(JSON.stringify(turn))), 1);

  const respond = snapshot => {
    const claim = act(snapshot, "coup", "steal:1");
    return driver.apply(claim, driver.automatic(claim));
  };
  assert.deepEqual(respond(turn).challenge, { challenger: 1, counter: false });
  assert.deepEqual(respond({ ...turn, round: 8 }).lastPlay.reactions, [{ seat: 1, kind: "accept" }]);
  const olderSnapshot = structuredClone(turn);
  delete olderSnapshot.botHistory;
  assert.equal(Object.hasOwn(driver.project(turn).coup, "botHistory"), false);
  assert.deepEqual(respond(olderSnapshot).lastPlay.reactions, [{ seat: 1, kind: "accept" }]);
});

test("Coup: comprovar ou trocar uma carta limpa as pistas antigas sobre a mão", () => {
  const state = setup("coup");
  state.hands[0] = ["Embaixador", "Capitão"];
  const otherPlayer = { round: 1, seat: 1, role: "Condessa", kind: "block" };
  state.botHistory = [{ round: 1, seat: 0, role: "Capitão", kind: "concession" }, otherPlayer];

  const declared = act(state, "coup", "exchange");
  const proof = act(act(declared, "coup", "challenge"), "coup", "prove:0");
  assert.deepEqual(proof.botHistory, [otherPlayer]);

  const exchanging = act(declared, "coup", "pass");
  const swapped = act(act(exchanging, "coup", "card:3"), "coup", "card:2");
  assert.deepEqual(swapped.botHistory, [otherPlayer]);
});

test("Coup: provar o Assassino revela automaticamente as duas influências do alvo que desafiou", () => {
  const driver = gameDriver("coup");
  let s = setup("coup");
  s.hands = [
    ["Assassino", "Duque"],
    ["Capitão", "Condessa"],
  ];
  s.coins[0] = 3;
  assert.deepEqual(driver.projectFor(s, 0).choices.map(choice => choice.label), [
    "Renda", "Ajuda externa", "Imposto · Duque", "Trocar · Embaixador", "Roubar · Pessoa 1", "Assassinar · Pessoa 1",
  ]);
  s = act(s, "coup", "kill:1");
  assert.ok(driver.project(s).log.includes("Pessoa 0 pagou 3 moedas para assassinar Pessoa 1 como Assassino."));
  const influences = [...s.deck, ...s.hands.flat()].sort();
  s = act(s, "coup", "challenge");
  assert.equal(s.phase, "answer-challenge");
  assert.equal(driver.decision(s).seat, 0);
  assert.equal(driver.automatic(s), null);
  assert.deepEqual(driver.project(s).choices, []);
  assert.deepEqual(driver.projectFor(s, 1).choices, []);
  assert.deepEqual(driver.projectFor(s, 0).choices.map(choice => choice.key), ["card:1", "prove:0"]);
  assert.deepEqual(s.hands[0], ["Assassino", "Duque"]);
  assert.equal(s.cardEvents.length, 0);
  assert.equal(driver.automatic(driver.replace(s, 0)).key, "prove:0");
  const finished = act(s, "coup", "prove:0");
  const court = driver.project(finished).coup;
  assert.deepEqual(court.cardEvents, [{ kind: "proof", seat: 0, role: "Assassino" }, { kind: "loss", seat: 1, count: 2 }]);
  assert.equal(court.proofSlot, undefined);
  assert.equal(driver.projectFor(finished, 1).coup.proofSlot, undefined);
  assert.equal(driver.projectFor(finished, 0).coup.proofSlot, 0);
  assert.deepEqual([...finished.deck, ...finished.hands.flat(), ...finished.shown.flat()].sort(), influences);
  assert.equal(finished.hands[0].length, 2);
  assert.equal(finished.hands[0][1], "Duque");
  assert.deepEqual(court.ownHand, []);
  assert.equal(court.pending, undefined);
  assert.deepEqual(court.lastPlay.reactions, [{ seat: 1, kind: "challenge" }]);
  assert.deepEqual(court.seats[1], { coins: 0, hiddenCount: 0, revealed: ["Capitão", "Condessa"] });
  assert.deepEqual(finished.winners, [0]);
  assert.deepEqual(finished.eliminations, [1]);
  assert.deepEqual(finished.log.slice(-5), [
    "Pessoa 0 venceu o desafio de Pessoa 1 e trocou a carta que mostrou: Assassino · variante 1.",
    "Pessoa 1 perdeu uma influência: Capitão · variante 1.",
    "Pessoa 1 perdeu uma influência: Condessa · variante 1.",
    "Pessoa 1 ficou sem influência e saiu da disputa.",
    "Pessoa 0 venceu a partida.",
  ]);
  assert.equal(finished.coins[0], 0);
  assert.equal(driver.automatic(finished), null);

  // Uma partida salva entre a comprovação e a perda também resolve as duas juntas.
  const savedLoss = { ...s, phase: "loss", turn: 1, after: "block", challenge: undefined };
  const resumed = automaticCoup(savedLoss, "lose-both");
  assert.deepEqual(resumed.shown[1], finished.shown[1]);
  assert.deepEqual(resumed.winners, [0]);
});

test("Coup: blefe de Condessa desafiado revela as duas influências e passa a vez", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 3);
  initial.hands[1] = ["Capitão", "Duque"];
  initial.coins[0] = 4;
  let s = act(initial, "coup", "kill:1");
  s = act(s, "coup", "block:Condessa", 1);
  s = act(s, "coup", "pass", 2);
  s = act(s, "coup", "challenge", 0);
  assert.equal(s.phase, "answer-challenge");
  assert.deepEqual(driver.project(s).coup.seats[1], { coins: 2, hiddenCount: 2, revealed: [] });
  const resolved = automaticCoup(s, "lose-both");
  assert.deepEqual(driver.project(resolved).coup.cardEvents, [{ kind: "loss", seat: 1, count: 2 }]);
  assert.deepEqual(resolved.shown[1], ["Capitão", "Duque"]);
  assert.equal(resolved.players[1].active, false);
  assert.deepEqual(resolved.eliminations, [1]);
  assert.deepEqual(resolved.coins, [1, 0, 2]);
  assert.equal(resolved.phase, "action");
  assert.equal(resolved.turn, 2);
});
test("Coup: a última influência responde ao desafio com prova ou perda automática", () => {
  const initial = setup("coup");
  initial.hands = [["Capitão"], ["Embaixador"]];
  initial.shown = [["Condessa"], ["Assassino"]];
  const stealing = act(initial, "coup", "steal:1");
  const challengedAction = act(stealing, "coup", "challenge");
  const proved = automaticCoup(challengedAction, "prove:0");
  assert.equal(proved.hands[0].length, 1);
  assert.deepEqual(proved.shown[0], ["Condessa"]);
  assert.deepEqual(proved.cardEvents, [{ kind: "proof", seat: 0, role: "Capitão" }]);
  const challengerLost = automaticCoup(proved, "card:0");
  assert.deepEqual(challengerLost.shown[1], ["Assassino", "Embaixador"]);
  assert.deepEqual(challengerLost.coins, [3, 0]);
  assert.deepEqual(challengerLost.winners, [0]);

  const bluff = { ...challengedAction, hands: [["Duque"], ["Embaixador"]] };
  const yielded = automaticCoup(bluff, "card:0");
  assert.deepEqual(yielded.shown[0], ["Condessa", "Duque"]);
  assert.deepEqual(yielded.winners, [1]);

  const blocked = act(stealing, "coup", "block:Embaixador");
  const challengedBlock = act(blocked, "coup", "challenge");
  const provedBlock = automaticCoup(challengedBlock, "prove:0");
  assert.equal(provedBlock.hands[1].length, 1);
  assert.deepEqual(automaticCoup(provedBlock, "card:0").winners, [1]);
});

test("Coup: Golpe obrigatório seleciona o único alvo e revela a última carta dele", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 3);
  initial.coins[0] = 10;
  assert.deepEqual(driver.projectFor(initial, 0).choices.map(option => option.key), ["coup:1", "coup:2"]);
  assert.equal(driver.automatic(initial), null);
  initial.players[2].active = false;
  initial.hands[1] = ["Duque"];
  initial.hands[2] = [];
  const hit = automaticCoup(initial, "coup:1");
  assert.equal(hit.coins[0], 3);
  assert.equal(hit.phase, "loss");
  assert.equal(hit.reactionDeadline, undefined);
  const resolved = automaticCoup(hit, "card:0");
  assert.deepEqual(resolved.winners, [0]);
  assert.deepEqual(resolved.cardEvents, [{ kind: "loss", seat: 1 }]);
  assert.deepEqual(resolved.players.map(player => player.placement), [1, 2, 3]);
});
test("Coup: quem tem a influência pode ceder o desafio à ação ou ao bloqueio", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup");
  initial.hands = [["Capitão", "Duque"], ["Embaixador", "Condessa"]];

  const stealing = act(initial, "coup", "steal:1");
  const challengedAction = act(stealing, "coup", "challenge");
  const yieldedAction = act(challengedAction, "coup", "card:1");
  assert.deepEqual(yieldedAction.hands[0], ["Capitão"]);
  assert.deepEqual(yieldedAction.shown[0], ["Duque"]);
  assert.deepEqual(yieldedAction.coins, initial.coins);
  assert.deepEqual(yieldedAction.deck, initial.deck);
  assert.equal(yieldedAction.phase, "action");
  assert.equal(yieldedAction.turn, 1);

  const blocked = act(stealing, "coup", "block:Embaixador");
  const challengedBlock = act(blocked, "coup", "challenge");
  assert.equal(driver.decision(challengedBlock).seat, 1);
  assert.deepEqual(driver.projectFor(challengedBlock, 1).choices.map(choice => choice.key), ["card:1", "prove:0"]);
  assert.equal(driver.authorize(challengedBlock, 1, { type: "social-choice", game: "coup", seat: 1, key: "card:0" }), false);
  assert.equal(driver.authorize(challengedBlock, 1, { type: "social-choice", game: "coup", seat: 1, key: "prove:1" }), false);
  const yieldedBlock = act(challengedBlock, "coup", "card:1");
  assert.deepEqual(yieldedBlock.hands[1], ["Embaixador"]);
  assert.deepEqual(yieldedBlock.shown[1], ["Condessa"]);
  assert.deepEqual(yieldedBlock.coins, [3, 0]);
  assert.equal(yieldedBlock.phase, "action");

  const provedBlock = act(challengedBlock, "coup", "prove:0");
  assert.equal(provedBlock.turn, 0);
  const lostChallenge = act(provedBlock, "coup", "card:1");
  assert.deepEqual(lostChallenge.coins, initial.coins);
  assert.equal(lostChallenge.phase, "action");
});
test("Coup: o Embaixador contestado pode ser mostrado, e só outra carta pode ser perdida", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 3);
  initial.hands = [["Assassino", "Embaixador"], ["Duque", "Capitão"], ["Condessa", "Duque"]];
  const exchanging = act(initial, "coup", "exchange");
  const challenged = act(exchanging, "coup", "challenge");
  const response = key => ({ type: "social-choice", game: "coup", seat: 0, key });
  assert.deepEqual(driver.projectFor(challenged, 0).choices.map(choice => choice.key), ["card:0", "prove:1"]);
  assert.equal(driver.authorize(challenged, 0, response("card:1")), false);
  assert.throws(() => driver.apply(challenged, response("card:1")), /ILLEGAL_ACTION/);

  const yielded = driver.apply(challenged, response("card:0"));
  assert.deepEqual(yielded.hands[0], ["Embaixador"]);
  assert.deepEqual(yielded.shown[0], ["Assassino"]);
  assert.equal(yielded.phase, "action");

  const proved = driver.apply(challenged, response("prove:1"));
  assert.equal(proved.hands[0].length, 2);
  assert.deepEqual(proved.shown[0], []);
  assert.equal(proved.turn, 1);
  const resolved = act(proved, "coup", "card:0");
  assert.deepEqual(resolved.shown[1], ["Duque"]);
  assert.equal(resolved.phase, "exchange");

  const firstReturn = act(resolved, "coup", "card:1");
  const secondReturn = act(firstReturn, "coup", "card:0");
  for (const [returned, slot] of [[firstReturn, 1], [secondReturn, 0]]) {
    const publicCourt = driver.project(returned).coup;
    assert.deepEqual(publicCourt.cardEvents, [{ kind: "return", seat: 0 }]);
    assert.equal(publicCourt.returnSlot, undefined);
    assert.equal(driver.projectFor(returned, 1).coup.returnSlot, undefined);
    assert.equal(driver.projectFor(returned, 0).coup.returnSlot, slot);
  }
  assert.equal(secondReturn.phase, "action");
  assert.equal(secondReturn.hands[0].length, 2);

  const ambassadors = [{ role: "Embaixador", variant: 2 }, { role: "Embaixador", variant: 3 }];
  const identical = { ...challenged, hands: [ambassadors, ...challenged.hands.slice(1)] };
  assert.equal(driver.automatic(identical), null);
  assert.deepEqual(driver.projectFor(identical, 0).choices.map(choice => choice.key), ["prove:0"]);
  assert.equal(driver.automatic(driver.replace(identical, 0)).key, "prove:0");
  const identicalProof = driver.apply(identical, response("prove:0"));
  assert.equal(identicalProof.hands[0].length, 2);
  assert.deepEqual(identicalProof.hands[0][1], ambassadors[1]);
  assert.deepEqual(driver.project(identicalProof).coup.cardEvents, [
    { kind: "proof", seat: 0, role: "Embaixador", variant: 2 },
  ]);
  const bluff = { ...challenged, hands: [["Assassino", "Duque"], ...challenged.hands.slice(1)] };
  assert.deepEqual(driver.projectFor(bluff, 0).choices.map(choice => choice.key), ["card:0", "card:1"]);
});
test("Coup: reações públicas identificam os assentos até a próxima declaração", () => {
  const driver = gameDriver("coup");
  let s = setup("coup", 3);
  s = act(s, "coup", "steal:1");
  delete s.lastPlay; // Uma partida salva antes dos balões ainda pode receber respostas.
  assert.deepEqual(driver.projectFor(s, 1).choices.map(choice => choice.key), [
    "pass@1/claim", "challenge@1/claim", "block:Capitão@1/claim", "block:Embaixador@1/claim",
  ]);
  const accepted = act(act(s, "coup", "pass"), "coup", "pass");
  assert.equal(accepted.phase, "action");
  assert.deepEqual(accepted.coins, [4, 0, 2]);

  s = act(s, "coup", "block:Embaixador");
  assert.deepEqual(driver.projectFor(s, 2).choices.map(choice => choice.key), ["pass@1/claim", "challenge@1/claim"]);
  assert.equal(driver.project(s).coup.pending.block, undefined);

  const bluff = act({ ...s, hands: [["Duque", "Assassino"], s.hands[1], s.hands[2]] }, "coup", "challenge");
  const interrupted = act(bluff, "coup", "card:0");
  assert.equal(interrupted.phase, "action");
  assert.equal(driver.project(interrupted).coup.lastPlay.block, undefined);
  assert.deepEqual(interrupted.coins, [2, 2, 2]);

  s = act(s, "coup", "pass");
  assert.deepEqual(driver.project(s).coup.pending.block, { seat: 1, role: "Embaixador" });
  assert.deepEqual(driver.project(s).coup.lastPlay.reactions, [
    { seat: 2, kind: "accept" },
  ]);
  s = act(s, "coup", "pass");
  s = act(s, "coup", "pass");
  const { pending, lastPlay } = driver.project(s).coup;
  assert.equal(s.phase, "action");
  assert.equal(s.turn, 1);
  assert.deepEqual(s.coins, [2, 2, 2]);
  assert.equal(pending, undefined);
  assert.deepEqual(lastPlay, {
    action: "Roubar", actor: 0, target: 1, role: "Capitão",
    block: { seat: 1, role: "Embaixador" },
    reactions: [{ seat: 2, kind: "accept-block" }, { seat: 0, kind: "accept-block" }],
  });
  s = act(s, "coup", "income");
  assert.deepEqual(driver.project(s).coup.lastPlay, { action: "Renda", actor: 1, reactions: [] });
});
test("Coup: respostas simultâneas preservam o prazo e comandos ficam vinculados à janela", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const driver = gameDriver("coup");
  const initial = setup("coup", 10);
  const claim = act(initial, "coup", "steal:1");
  const reaction = (seat, key) => ({ type: "social-choice", game: "coup", seat, key });
  const challenge = reaction(9, "challenge@1/claim");
  assert.ok(driver.authorize(claim, 9, challenge));
  assert.equal(driver.decisionFor(claim, 9).key, "1/claim");
  assert.equal(driver.decisionFor(claim, 0), null);
  assert.equal(driver.concurrentActions(challenge), true);
  assert.equal(driver.concurrentActions(reaction(0, "prove:0")), false);
  assert.equal(driver.project(claim).deadline, 16_000);

  t.mock.timers.tick(5_000);
  const accepted = act(claim, "coup", "pass", 2);
  assert.equal(driver.decisionFor(accepted, 2), null);
  assert.equal(driver.decisionFor(accepted, 9).key, "1/claim");
  assert.equal(driver.project(driver.parse(JSON.parse(JSON.stringify(accepted)))).deadline, 16_000);
  assert.ok(driver.authorize(accepted, 9, challenge));
  const challenged = driver.apply(accepted, challenge);
  assert.equal(driver.project(challenged).deadline, null);
  assert.equal(driver.authorize(challenged, 1, reaction(1, "challenge@1/claim")), false);

  const declaringBlock = act(accepted, "coup", "block:Embaixador", 1);
  t.mock.timers.tick(10_000);
  assert.equal(driver.authorize(declaringBlock, 9, challenge), false);
  assert.equal(driver.authorize(declaringBlock, 3, reaction(3, "timeout")), false);
  const awaitingBlockChallenge = driver.apply(declaringBlock, driver.automatic(declaringBlock));
  assert.equal(awaitingBlockChallenge.phase, "challenge-block");
  assert.equal(driver.project(awaitingBlockChallenge).deadline, 31_000);
  assert.ok(driver.authorize(awaitingBlockChallenge, 0, reaction(0, "challenge@1/challenge-block")));
  assert.ok(driver.authorize(awaitingBlockChallenge, 9, reaction(9, "challenge@1/challenge-block")));
  assert.equal(driver.authorize(awaitingBlockChallenge, 9, challenge), false);
  t.mock.timers.tick(15_000);
  const resolved = driver.apply(awaitingBlockChallenge, driver.automatic(awaitingBlockChallenge));
  assert.equal(resolved.phase, "action");
  assert.equal(driver.project(resolved).deadline, null);
  assert.deepEqual(resolved.coins, initial.coins);
});

test("Coup: usa o tempo configurado em cada janela e preserva o prazo ao retomar", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const driver = gameDriver("coup");
  for (const reactionSeconds of ["10", "15", "20", "30"]) {
    const initial = setup("coup", 3, { ...gameDefinitions.coup.defaults, reactionSeconds });
    const startedAt = Date.now();
    const duration = Number(reactionSeconds) * 1000;
    const claim = act(initial, "coup", "steal:1");
    assert.equal(driver.project(claim).deadline, startedAt + duration);
    const attemptedBlock = act(claim, "coup", "block:Capitão", 1);
    t.mock.timers.tick(500);
    const resumed = driver.parse(JSON.parse(JSON.stringify(attemptedBlock)));
    assert.equal(driver.project(resumed).deadline, startedAt + duration);
    const declaredBlock = act(resumed, "coup", "pass", 2);
    assert.equal(driver.project(declaredBlock).deadline, startedAt + 500 + duration);
    const challenged = act(declaredBlock, "coup", "challenge", 0);
    assert.equal(driver.project(challenged).deadline, null);
  }

  const old = setup("coup", 2, { mode: "social" });
  delete old.reactionSeconds;
  const claim = act(old, "coup", "tax");
  assert.equal(driver.project(claim).deadline, Date.now() + 15_000);
});

test("Coup: expira silêncios, permite bloquear Ajuda externa fora da fila e recupera janelas antigas", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const driver = gameDriver("coup");
  const initial = setup("coup", 3);
  const aid = act(initial, "coup", "aid");
  assert.equal(act(aid, "coup", "block:Duque", 2).phase, "challenge-block");

  const claim = act(initial, "coup", "steal:1");
  delete claim.reactionDeadline;
  const bootstrapped = driver.apply(claim, driver.automatic(claim));
  assert.equal(driver.project(bootstrapped).deadline, 16_000);
  assert.equal(driver.automatic(driver.replace(bootstrapped, 2)).key, "bot-reactions");
  t.mock.timers.tick(15_000);
  const resolved = driver.apply(bootstrapped, driver.automatic(bootstrapped));
  assert.deepEqual(resolved.coins, [4, 0, 2]);
  assert.deepEqual(resolved.lastPlay.reactions, [
    { seat: 1, kind: "accept", timedOut: true },
    { seat: 2, kind: "accept", timedOut: true },
  ]);
  assert.deepEqual(resolved.log.slice(-3), [
    "Pessoa 1 deixou passar a ação de Pessoa 0 (Roubar) por tempo esgotado.",
    "Pessoa 2 deixou passar a ação de Pessoa 0 (Roubar) por tempo esgotado.",
    "Pessoa 0 roubou 2 moedas de Pessoa 1.",
  ]);
});

test("Coup: todos os bots pendentes reagem no mesmo avanço automático", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 6);
  const bots = [1, 2, 4, 5];
  const claim = bots.reduce((state, seat) => driver.replace(state, seat), act(initial, "coup", "tax"));
  const action = driver.automatic(claim);
  assert.equal(action.key, "bot-reactions");
  assert.equal(driver.authorize(claim, action.seat, action), false);

  const resolved = driver.apply(claim, action);
  assert.equal(resolved.step, claim.step + 1);
  assert.equal(resolved.round, claim.round);
  if (resolved.phase === "claim") {
    assert.equal(driver.automatic(resolved), null);
    assert.deepEqual(resolved.queue, [3]);
    assert.equal(resolved.reactionDeadline, claim.reactionDeadline);
    assert.deepEqual(resolved.lastPlay.reactions.map(reaction => reaction.seat).sort(), bots);
    assert.ok(resolved.lastPlay.reactions.every(reaction => reaction.kind === "accept" && !reaction.timedOut));
    assert.ok(driver.decisionFor(resolved, 3));
  } else {
    assert.equal(resolved.phase, "answer-challenge");
    assert.deepEqual(resolved.queue, []);
    const reactions = resolved.lastPlay.reactions;
    assert.equal(reactions.at(-1).kind, "challenge");
    assert.ok(reactions.slice(0, -1).every(reaction => reaction.kind === "accept"));
    assert.ok(reactions.every(reaction => bots.includes(reaction.seat) && !reaction.timedOut));
  }
});

test("Coup: avanço de bots selecionado antes do prazo resolve o silêncio se o prazo vencer", t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const driver = gameDriver("coup");
  const initial = driver.replace(setup("coup", 3), 1);
  const claim = act(initial, "coup", "tax");
  const saved = driver.parse(JSON.parse(JSON.stringify(claim)));
  t.mock.timers.tick(14_999);
  const automatic = driver.automatic(saved);
  assert.equal(automatic.key, "bot-reactions");
  assert.ok(driver.decisionFor(saved, 2));

  t.mock.timers.tick(1);
  assert.equal(driver.decisionFor(saved, 2), null);
  assert.equal(driver.authorize(saved, 2, { ...automatic, seat: 2, key: "challenge@1/claim" }), false);
  const resolved = driver.apply(saved, automatic);
  assert.equal(resolved.phase, "action");
  assert.equal(resolved.turn, 1);
  assert.deepEqual(resolved.coins, [5, 2, 2]);
  assert.deepEqual(resolved.lastPlay.reactions, [
    { seat: 1, kind: "accept", timedOut: true },
    { seat: 2, kind: "accept", timedOut: true },
  ]);
  assert.throws(() => driver.apply(resolved, automatic), /ILLEGAL_ACTION/);
});

test("Coup: qualquer adversário pode blefar um Duque, e derrubar o bloqueio paga a Ajuda externa uma vez", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 4);
  initial.hands[2] = ["Assassino", "Condessa"];
  let state = act(initial, "coup", "aid");
  assert.deepEqual(driver.projectFor(state, 0).choices, []);
  assert.deepEqual(driver.projectFor(state, 2).choices.map(option => option.key), ["pass@1/block", "block:Duque@1/block"]);
  state = act(state, "coup", "block:Duque", 2);
  assert.deepEqual(driver.projectFor(state, 2).choices, []);
  assert.equal(driver.authorize(state, 1, { type: "social-choice", game: "coup", seat: 1, key: "block:Duque@1/block" }), false);
  state = act(state, "coup", "challenge", 3);
  assert.equal(state.turn, 2);
  state = act(state, "coup", "card:1", 2);
  assert.deepEqual(state.shown[2], ["Condessa"]);
  assert.deepEqual(state.shown[3], []);
  assert.deepEqual(state.coins, [4, 2, 2, 2]);
  assert.equal(state.phase, "action");
  assert.equal(state.turn, 1);
});

test("Coup: preserva a Condessa pré-declarada enquanto outro jogador desafia o Assassino", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 4);
  initial.hands[0] = ["Assassino", "Duque"];
  initial.hands[1] = ["Condessa", "Capitão"];
  initial.coins[0] = 3;
  let state = act(initial, "coup", "kill:1");
  assert.deepEqual(driver.projectFor(state, 2).choices.map(option => option.key), ["pass@1/claim", "challenge@1/claim"]);
  state = act(state, "coup", "block:Condessa", 1);
  assert.equal(driver.project(state).coup.pending.block, undefined);
  state = act(state, "coup", "challenge", 3);
  state = act(state, "coup", "prove:0");
  state = act(state, "coup", "card:0");
  assert.equal(state.phase, "challenge-block");
  assert.deepEqual(driver.project(state).coup.pending.block, { seat: 1, role: "Condessa" });
  assert.deepEqual(state.queue, [2, 3, 0]);

  state = act(state, "coup", "challenge", 0);
  state = act(state, "coup", "prove:0", 1);
  state = act(state, "coup", "card:0", 0);
  assert.equal(state.phase, "action");
  assert.equal(state.turn, 1);
  assert.deepEqual(state.hands.map(hand => hand.length), [1, 2, 2, 1]);
  assert.deepEqual(state.coins, [0, 2, 2, 2]);
});

test("Coup: retoma Trocar com uma influência e devolve exatamente duas cartas", () => {
  const driver = gameDriver("coup");
  const initial = setup("coup", 3);
  initial.shown[0].push(initial.hands[0].pop());
  const allCards = state => [...state.deck, ...state.hands.flat(), ...state.shown.flat()].sort();
  let state = act(initial, "coup", "exchange");
  state = act(act(state, "coup", "pass"), "coup", "pass");
  assert.equal(state.phase, "exchange");
  assert.equal(state.hands[0].length, 3);
  state = act(state, "coup", "card:2");
  state = driver.parse(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(driver.projectFor(state, 0).choices.map(option => option.key), ["card:0", "card:1"]);
  assert.equal(driver.projectFor(state, 1).coup.returnSlot, undefined);
  assert.equal(driver.authorize(state, 1, { type: "social-choice", game: "coup", seat: 1, key: "card:1" }), false);
  state = act(state, "coup", "card:1");
  assert.equal(state.phase, "action");
  assert.equal(state.turn, 1);
  assert.equal(state.hands[0].length, 1);
  assert.deepEqual(state.shown[0], initial.shown[0]);
  assert.deepEqual(allCards(state), allCards(initial));
});

test("Coup: devolve o custo de Assassinar derrubado por desafio e mantém o custo após bloqueio", () => {
  const initial = setup("coup");
  initial.hands = [["Duque", "Capitão"], ["Condessa", "Embaixador"]];
  initial.coins[0] = 4;
  const assassination = act(initial, "coup", "kill:1");
  const blocked = act(assassination, "coup", "block:Condessa");
  assert.equal(act(blocked, "coup", "pass").coins[0], 1);
  const challenged = act(assassination, "coup", "challenge");
  assert.equal(act(challenged, "coup", "card:0").coins[0], 4);
});

test("Coup: rouba as moedas do alvo eliminado depois de perder o desafio ao bloqueio", () => {
  for (const count of [2, 3]) {
    const initial = setup("coup", count);
    initial.hands[1] = ["Duque"];
    initial.coins[1] = 5;
    let state = act(initial, "coup", "steal:1");
    state = act(state, "coup", "block:Embaixador", 1);
    if (count === 3) state = act(state, "coup", "pass", 2);
    state = act(state, "coup", "challenge", 0);
    state = automaticCoup(state, "card:0");
    assert.equal(state.coins[0], initial.coins[0] + 2);
    assert.equal(state.coins[1], 0);
    assert.equal(state.players[1].active, false);
    assert.equal(state.phase, count === 2 ? "over" : "action");
  }
});
test("Secret Hitler: eleição especial volta à sucessão original, caos ignora o poder e terceiro ato habilita vitória eleitoral", () => {
  const id = "secret-hitler",
    d = gameDriver(id);
  let s = setup(id, 7);
  s.phase = "special";
  s.pres = s.turn = 0;
  s = act(s, id, "seat:3");
  s = act(s, id, "seat:2");
  while (s.phase === "vote") s = act(s, id, "no");
  assert.equal(s.pres, 1);
  s.failed = 2;
  s.fas = 2;
  s.deck[s.deck.length - 1] = "Fascista";
  s = act(s, id, d.projectFor(s, s.turn).choices[0].key);
  while (s.phase === "vote") s = act(s, id, "no");
  assert.equal(s.fas, 3);
  assert.equal(s.phase, "nominate");
  assert.equal(s.failed, 0);
  s.roles = [
    "Liberal",
    "Liberal",
    "Hitler",
    "Fascista",
    "Fascista",
    "Liberal",
    "Liberal",
  ];
  s.pres = s.turn = 0;
  s = act(s, id, "seat:2");
  while (s.phase === "vote") s = act(s, id, "yes");
  assert.deepEqual(s.winners, [2, 3, 4]);
});
function dixitSetup(playerCount, count, onlyBots = false) {
  const driver = currentGameDriver("dixit");
  const setup = Array.from({ length: playerCount }, (_, index) => ({ name: `Pessoa ${index}`, kind: "human" }));
  return driver.create({ setup, options: gameDefinitions.dixit.defaults, content: imageDeck(count), onlyBots }, "Pessoa 0");
}
function dixitAction(driver, state, seat, index = 0, text) {
  return { type: "social-choice", game: "dixit", seat, key: driver.projectFor(state, seat).choices[index].key, ...(text && { text }) };
}
function gallery(driver, state) {
  state = driver.apply(state, dixitAction(driver, state, state.story, 0, "Maré de papel"));
  for (const seat of state.players.keys()) {
    if (seat !== state.story) state = driver.apply(state, dixitAction(driver, state, seat));
  }
  return state;
}
function voteOn(driver, state, seat, index) {
  return driver.apply(state, { type: "social-choice", game: "dixit", seat, key: `vote:${state.round}:${index}` });
}

test("Dixit: envio e voto simultâneos mantêm sigilo, rejeitam duplicatas e apuram uma vez", () => {
  const driver = currentGameDriver("dixit");
  let state = dixitSetup(3, 26);
  assert.throws(() => dixitSetup(3, 25), /Baralho insuficiente/);
  assert.deepEqual(driver.project(state).dixit.hand, []);
  assert.equal(driver.projectFor(state, 1).dixit.hand.length, 7);
  const clueCard = driver.projectFor(state, 0).dixit.hand[0];
  state = driver.apply(state, dixitAction(driver, state, 0, 0, "Uma ilha em silêncio"));
  const first = dixitAction(driver, state, 1);
  const second = dixitAction(driver, state, 2);
  assert.ok(driver.concurrentActions(first));
  assert.ok(driver.decisionFor(state, 1));
  assert.ok(driver.decisionFor(state, 2));
  state = driver.apply(state, second);
  assert.deepEqual(driver.project(state).dixit.ready, [0, 2]);
  assert.deepEqual(driver.project(state).dixit.gallery, []);
  assert.equal(driver.project(state).dixit.submittedClueCard, undefined);
  assert.equal(driver.projectFor(state, 1).dixit.submittedClueCard, undefined);
  assert.equal(driver.projectFor(state, 2).dixit.submittedClueCard, undefined);
  assert.deepEqual(driver.projectFor(state, 0).dixit.submittedClueCard, clueCard);
  assert.equal(driver.authorize(state, 2, second), false);
  assert.ok(driver.authorize(state, 1, first));
  state = driver.apply(state, first);
  const before = driver.project(state).dixit;
  assert.equal(driver.projectFor(state, 0).dixit.submittedClueCard, undefined);
  assert.equal(before.gallery.length, 5);
  assert.ok(before.gallery.every(card => !("author" in card) && !("voters" in card)));
  assert.equal(driver.projectFor(state, 1).dixit.gallery.filter(card => card.own).length, 2);
  const answer = state.entries.findIndex(card => card.seat === 0);
  const own = state.entries.findIndex(card => card.seat === 1);
  assert.throws(() => voteOn(driver, state, 1, own), /ILLEGAL_ACTION/);
  state = voteOn(driver, state, 1, answer);
  assert.deepEqual(driver.project(state).dixit.ready, [1]);
  assert.equal(driver.project(state).dixit.ownVote, null);
  assert.equal(driver.projectFor(state, 1).dixit.ownVote, answer);
  state = voteOn(driver, state, 2, own);
  const after = driver.project(state).dixit;
  assert.deepEqual(after.gallery.map(card => card.slot), before.gallery.map(card => card.slot));
  assert.deepEqual(after.gallery[answer].voters, [1]);
  assert.deepEqual(after.gains, [{ base: 3, bonus: 0 }, { base: 3, bonus: 1 }, { base: 0, bonus: 0 }]);
  assert.deepEqual(state.players.map(player => player.score), [3, 4, 0]);
  assert.equal(driver.automatic(state), null);
  const expired = { ...state, revealDeadline: Date.now() - 1 };
  assert.equal(driver.automatic(expired), null);
  assert.equal(after.nextStoryteller, 1);
  assert.deepEqual(after.hand, []);
  assert.deepEqual(driver.projectFor(state, 0).choices, []);
  assert.equal(driver.projectFor(state, 0).dixit.hand.length, 6);
  const upcoming = driver.projectFor(state, 1);
  assert.equal(upcoming.dixit.hand.length, 7);
  const card = upcoming.dixit.hand.at(-1);
  assert.ok(state.deck.includes(card.slot));
  const clue = dixitAction(driver, state, 1, upcoming.choices.length - 1, "Uma nova pista");
  assert.equal(driver.authorize(state, 0, { ...clue, seat: 0 }), false);
  assert.equal(driver.authorize(state, 1, { ...clue, text: undefined }), false);
  const botState = driver.replace(expired, 1);
  const automaticClue = driver.automatic(botState);
  assert.equal(automaticClue.seat, 1);
  assert.ok(automaticClue.text);
  assert.equal(driver.apply(botState, automaticClue).phase, "submit");
  state = driver.apply(expired, clue);
  assert.deepEqual(state.hands.map(hand => hand.length), [7, 6, 7]);
  assert.equal(state.deck.length, 0);
  assert.equal(state.round, 2);
  assert.equal(state.phase, "submit");
  assert.equal(state.clue, clue.text);
  assert.deepEqual(driver.projectFor(state, 1).dixit.submittedClueCard, card);
  assert.equal(driver.authorize(state, 1, clue), false);
  assert.equal(driver.authorize(state, 2, second), false);
});

test("Dixit: unanimidade, nenhum acerto, empate e fim do monte para mesas de 3 a 6", () => {
  for (const [players, cardCount] of [[3, 26], [4, 28], [5, 35], [6, 42]]) {
    const driver = currentGameDriver("dixit");
    let state = gallery(driver, dixitSetup(players, cardCount, true));
    const answer = state.entries.findIndex(entry => entry.seat === 0);
    for (let seat = 1; seat < players; seat++) state = voteOn(driver, state, seat, answer);
    assert.deepEqual(state.players.map(player => player.score), [0, ...Array(players - 1).fill(2)]);
    state = driver.apply(state, dixitAction(driver, state, 1, 0, "Uma nova pista"));
    assert.equal(state.story, 1);
    for (const seat of state.players.keys()) {
      if (seat !== state.story) state = driver.apply(state, dixitAction(driver, state, seat));
    }
    const votes = state.players.flatMap((_, seat) => seat === state.story ? [] : [{
      seat, vote: state.entries.findIndex(entry => entry.seat !== seat && entry.seat !== state.story),
    }]);
    for (const [seat, player] of state.players.entries()) {
      const bonus = votes.filter(({ vote }) => state.entries[vote].seat === seat).length;
      player.score = seat === state.story ? 7 : 5 - bonus;
    }
    for (const { seat, vote } of votes) state = voteOn(driver, state, seat, vote);
    assert.equal(state.gains[state.story].base, 0);
    assert.ok(state.gains.every((gain, seat) => seat === state.story || gain.base === 2));
    assert.ok(driver.finished(state));
    assert.equal(state.revealDeadline, null);
    assert.deepEqual(state.players.map(player => player.score), Array(players).fill(7));
    assert.deepEqual(driver.project(state).winners, state.players.map((_, seat) => seat));
  }
});

test("Dixit: bot joga enquanto pessoas escolhem e a meta encerra a partida no último voto", () => {
  const driver = currentGameDriver("dixit");
  let state = dixitSetup(4, 42);
  state = driver.replace(state, 3);
  state.players[0].score = 28;
  state = driver.apply(state, dixitAction(driver, state, 0, 0, "Um lugar esquecido"));
  const bot = driver.automatic(state);
  assert.equal(bot.seat, 3);
  state = driver.apply(state, bot);
  assert.ok(driver.decisionFor(state, 1));
  state = driver.apply(state, dixitAction(driver, state, 1));
  state = driver.apply(state, dixitAction(driver, state, 2));
  const answer = state.entries.findIndex(entry => entry.seat === 0);
  state = voteOn(driver, state, 1, answer);
  state = voteOn(driver, state, 2, state.entries.findIndex(entry => entry.seat === 1));
  assert.equal(driver.finished(state), false);
  state = voteOn(driver, state, 3, answer);
  assert.equal(driver.finished(state), true);
  assert.equal(state.players[0].score, 31);
  assert.equal(driver.automatic(state), null);
  const final = driver.project(state);
  assert.deepEqual(final.winners, [0]);
  assert.deepEqual(final.dixit.gallery[answer].voters, [1, 3]);
  assert.equal(final.dixit.nextStoryteller, undefined);
});
