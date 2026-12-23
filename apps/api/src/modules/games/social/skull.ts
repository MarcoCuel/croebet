import { randomInt } from "node:crypto";
import { z } from "zod";
import { skullCardSchema, skullOptionsSchema, type SkullCard, type Choice } from "@croebet/shared";
import { base, initial, next, opt, log, finish, type Rules, type Seats } from "./common.ts";
import { chooseSkullBotMove } from "./skull-bot.ts";

export const skullStateSchema = base.extend({
  players: base.shape.players.min(3).max(6),
  phase: z.enum(["opening", "placing", "bidding", "revealing", "loss", "starter", "resolved", "over"]),
  cards: z.array(z.array(skullCardSchema).max(4)),
  hands: z.array(z.array(skullCardSchema).max(4)),
  stacks: z.array(z.array(skullCardSchema).max(4)),
  revealed: z.array(z.array(skullCardSchema).max(4)),
  passed: z.array(z.boolean()),
  bids: z.array(z.number().int().nonnegative()).default([]),
  starter: z.number().int().nonnegative(),
  challenger: z.number().int().nullable(),
  bid: z.number().int().nonnegative(),
  progress: z.number().int().nonnegative(),
  skullOwner: z.number().int().nullable(),
  autoRevealOwn: z.boolean().default(false),
}).refine(s => {
  const count = s.players.length;
  if ([s.cards, s.hands, s.stacks, s.revealed, s.passed].some(a => a.length !== count)) return false;
  if (s.turn >= count || s.starter >= count || (s.challenger !== null && (s.challenger < 0 || s.challenger >= count))) return false;
  if (s.skullOwner !== null && (s.skullOwner < 0 || s.skullOwner >= count)) return false;
  if (s.autoRevealOwn && (s.phase !== "revealing" || s.challenger !== s.turn || !s.stacks[s.turn].length)) return false;
  const liveRound = !["resolved", "starter", "over"].includes(s.phase);
  return s.cards.every((cards, i) => {
    if (s.players[i].active !== (cards.length > 0)) return false;
    if (cards.filter(c => c === "skull").length > 1 || cards.filter(c => c === "flower").length > 3) return false;
    const roundCards = [...s.hands[i], ...s.stacks[i], ...s.revealed[i]];
    return !liveRound || [...cards].sort().join() === roundCards.sort().join();
  });
}, "Snapshot do Skull inconsistente.");
export type SkullState = z.infer<typeof skullStateSchema>;
const total = (s: SkullState) => s.stacks.reduce((sum, cards) => sum + cards.length, 0) + s.revealed.reduce((sum, cards) => sum + cards.length, 0);
const autoRevealDelayMs = 500;
const nextRoundDelayMs = 3000;
const stamp = (s: SkullState, key: string) => `${key}@${s.round}:${s.step}`;
function choices(s: SkullState, seat: number): Choice[] {
  if (s.phase === "over" || s.phase === "resolved" || seat !== s.turn) return [];
  const option = (key: string, label: string) => opt(stamp(s, key), label);
  const cards = (prefix: string, hand: SkullCard[]) => [...new Set(hand)].map(card => option(`${prefix}:${card}`, `${prefix === "lose" ? "Perder" : "Jogar"} ${card === "flower" ? "flor" : "caveira"}`));
  if (s.phase === "opening") return cards("place", s.hands[seat]);
  if (s.phase === "placing" || s.phase === "bidding") {
    const bids = Array.from({length: total(s) - s.bid}, (_, i) => option(`bid:${s.bid + i + 1}`, `Desafiar ${s.bid + i + 1}`));
    return s.phase === "placing" ? [...cards("place", s.hands[seat]), ...bids] : [...bids, option("pass", "Passar")];
  }
  if (s.phase === "revealing") {
    if (s.autoRevealOwn) return [];
    const own = s.stacks[seat].length > 0;
    return s.stacks.flatMap((stack, target) => stack.length && (!own || target === seat) ? [option(`reveal:${target}`, `Revelar pilha de ${s.players[target].name}`)] : []);
  }
  if (s.phase === "loss") return cards("lose", s.cards[seat]);
  if (s.phase === "starter") return s.players.flatMap((p, i) => p.active ? [option(`starter:${i}`, `${p.name} começa`)] : []);
  return [];
}
function winIfLast(s: SkullState) {
  const alive = s.players.flatMap((p, i) => p.active ? [i] : []);
  if (alive.length !== 1) return false;
  finish(s, alive, `${s.players[alive[0]].name} venceu como último sobrevivente.`);
  return true;
}
function lose(s: SkullState, card: SkullCard) {
  const seat = s.turn;
  s.cards[seat].splice(s.cards[seat].indexOf(card), 1);
  log(s, `${s.players[seat].name} perdeu um disco secreto.`);
  if (!s.cards[seat].length) {
    s.players[seat].active = false;
    log(s, `${s.players[seat].name} foi eliminado.`);
    if (winIfLast(s)) return;
    if (s.skullOwner === seat) { s.phase = "starter"; return; }
    s.starter = s.skullOwner!;
  } else s.starter = seat;
  s.phase = "resolved";
}
function newRound(s: SkullState) {
  s.round++;
  s.phase = "opening";
  s.turn = s.starter;
  s.hands = s.cards.map(cards => [...cards]);
  s.stacks = s.cards.map(() => []);
  s.revealed = s.cards.map(() => []);
  s.passed = s.players.map(() => false);
  s.bids = s.players.map(() => 0);
  s.bid = s.progress = 0;
  s.challenger = s.skullOwner = null;
  s.autoRevealOwn = false;
  log(s, `Rodada ${s.round}: ${s.players[s.starter].name} começa.`);
}
function startReveal(s: SkullState) {
  s.phase = "revealing";
  s.turn = s.challenger!;
  s.autoRevealOwn = false;
  log(s, `${s.players[s.turn].name} vai revelar ${s.bid} ${s.bid === 1 ? "disco" : "discos"}.`);
}
function nextBidder(s: SkullState) {
  let target = next(s, s.turn);
  while (s.passed[target]) target = next(s, target);
  if (target === s.challenger) startReveal(s);
  else s.turn = target;
}
export const skull: Rules<SkullState> = {
  id: "skull", schema: skullStateSchema, canActInactive: true,
  setup(people: Seats, rawOptions) {
    skullOptionsSchema.parse(rawOptions);
    const starter = randomInt(people.length);
    const cards: SkullCard[][] = people.map(() => ["flower", "flower", "flower", "skull"]);
    return { ...initial(people), phase: "opening", bids: people.map(() => 0), cards, hands: cards.map(c => [...c]), stacks: people.map(() => []), revealed: people.map(() => []), passed: people.map(() => false), starter, turn: starter, challenger: null, bid: 0, progress: 0, skullOwner: null, autoRevealOwn: false };
  },
  choices,
  systemAction(s) {
    if (s.phase === "resolved") return "next-round";
    if (s.phase === "revealing" && s.autoRevealOwn) return "auto-reveal";
  },
  deferredAutomaticMs: {
    minimumMs: autoRevealDelayMs,
    forState(s) {
      if (s.phase === "resolved") return nextRoundDelayMs;
      return s.autoRevealOwn ? autoRevealDelayMs : 1000;
    },
  },
  move(s, seat, rawKey) {
    const [action, value] = rawKey.split("@")[0].split(":");
    if (action === "place") {
      const card = value as SkullCard;
      s.hands[seat].splice(s.hands[seat].indexOf(card), 1);
      s.stacks[seat].push(card);
      log(s, `${s.players[seat].name} jogou um disco virado para baixo.`);
      s.turn = next(s, seat);
      if (s.phase === "opening" && s.turn === s.starter) s.phase = "placing";
    } else if (action === "bid") {
      s.bid = Number(value); s.bids[seat] = s.bid; s.challenger = seat; s.phase = "bidding";
      log(s, `${s.players[seat].name} desafiou ${s.bid} ${s.bid === 1 ? "disco" : "discos"}.`);
      if (s.bid === total(s)) startReveal(s); else nextBidder(s);
    } else if (action === "pass") {
      s.passed[seat] = true;
      log(s, `${s.players[seat].name} passou.`);
      nextBidder(s);
    } else if (action === "reveal" || action === "auto-reveal") {
      const target = action === "auto-reveal" ? seat : Number(value), card = s.stacks[target].pop()!;
      s.revealed[target].push(card);
      log(s, `${s.players[seat].name} revelou ${card === "flower" ? "uma flor" : "uma caveira"} de ${s.players[target].name}.`);
      if (card === "skull") {
        s.autoRevealOwn = false;
        s.skullOwner = target;
        if (seat === target) s.phase = "loss";
        else lose(s, s.cards[seat][randomInt(s.cards[seat].length)]);
      } else {
        s.progress++;
        if (seat === target && s.stacks[seat].length > 0) {
          s.autoRevealOwn = true;
        } else {
          s.autoRevealOwn = false;
          if (s.progress >= s.bid && !s.stacks[seat].length) {
            s.players[seat].score++;
            log(s, `${s.players[seat].name} completou o desafio.`);
            if (s.players[seat].score === 2) finish(s, [seat], `${s.players[seat].name} venceu com dois desafios.`);
            else { s.starter = seat; s.phase = "resolved"; }
          }
        }
      }
    } else if (action === "lose") lose(s, value as SkullCard);
    else if (action === "starter") { s.starter = Number(value); s.phase = "resolved"; }
    else if (action === "next-round") newRound(s);
  },
  bot(options, s, seat) {
    // Bots only receive their own cards and public table state.
    return chooseSkullBotMove(options, {
      seat,
      phase: s.phase,
      round: s.round,
      bid: s.bid,
      challenger: s.challenger,
      ownCards: s.cards[seat],
      ownStack: s.stacks[seat],
      scores: s.players.map(p => p.score),
      active: s.players.map(p => p.active),
      stackCounts: s.stacks.map(stack => stack.length),
      remaining: s.cards.map(cards => cards.length),
      passed: s.passed,
      bids: s.bids,
      revealed: s.revealed,
    });
  },
  screen(s, viewer) {
    const headings = { opening: "Todos jogam o primeiro disco", placing: "Jogue um disco ou inicie um desafio", bidding: "Aumente o lance ou passe", revealing: "Revele primeiro sua pilha, depois escolha os adversários", loss: "Escolha seu disco perdido em segredo", starter: "Escolha quem inicia a próxima rodada", resolved: "Desafio encerrado. Próxima rodada em instantes.", over: "Partida encerrada" };
    const heading = s.phase === "revealing" && s.autoRevealOwn ? `Revelando a pilha de ${s.players[s.turn].name}…` : headings[s.phase];
    return { heading, deadline: null,
      skull: { starter: s.starter, bid: s.bid, challenger: s.challenger, progress: s.progress, total: total(s), ownHand: viewer === null ? [] : s.hands[viewer], ownStack: viewer === null ? [] : s.stacks[viewer], seats: s.players.map((_, i) => ({ count: s.stacks[i].length, remaining: s.cards[i].length, passed: s.passed[i], bid: s.bids[i] ?? 0, revealed: s.revealed[i] })) },
      details: s.players.map((p, i) => `${p.score}/2 desafios · ${s.cards[i].length} ${s.cards[i].length === 1 ? "disco" : "discos"}${s.passed[i] ? " · passou" : ""}`),
    };
  },
};
