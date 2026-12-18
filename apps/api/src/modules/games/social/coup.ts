import { z } from "zod";
import { coupActionLabels, coupCardEventSchema, coupCardRole, coupCardSchema, coupOptionsSchema, coupReactionSchema, coupReactionSecondsSchema, type CoupCard } from "@croebet/shared";
import {
  base,
  initial,
  opt,
  shuffled,
  others,
  next,
  finish,
  log,
  type Rules,
} from "./common.ts";
import { chooseCoupAction, chooseCoupCard, chooseCoupReaction, type CoupBotEvent } from "./coup-bot.ts";
const roles = [
  "Duque",
  "Assassino",
  "Capitão",
  "Embaixador",
  "Condessa",
] as const;
const claim: Record<string, string> = {
  tax: "Duque",
  steal: "Capitão",
  kill: "Assassino",
  exchange: "Embaixador",
};
const names: Readonly<Record<string, string>> = coupActionLabels;
const schema = base.extend({
  deck: z.array(coupCardSchema),
  hands: z.array(z.array(coupCardSchema)),
  shown: z.array(z.array(coupCardSchema)),
  coins: z.array(z.number()),
  actor: z.number(),
  target: z.number(),
  action: z.string(),
  queue: z.array(z.number()),
  reactionSeconds: coupReactionSecondsSchema,
  reactionDeadline: z.number().int().positive().optional(),
  blocker: z.number(),
  blockRole: z.string(),
  defense: z.string().optional(),
  challenge: z.object({ challenger: z.number().int().nonnegative(), counter: z.boolean() }).optional(),
  after: z.enum(["end", "resolve", "blocked", "block", "retry"]),
  keep: z.number(),
  /** Seats in the order their last influence was lost. */
  eliminations: z.array(z.number().int().nonnegative()).default([]),
  cardEvents: z.array(coupCardEventSchema).optional(),
  proofSlot: z.number().int().nonnegative().optional(),
  returnSlot: z.number().int().nonnegative().optional(),
  botHistory: z.array(z.object({
    round: z.number().int().positive(),
    seat: z.number().int().nonnegative(),
    role: z.string(),
    kind: z.enum(["block", "concession"]),
  })).optional(),
  lastPlay: z.object({
    actor: z.number(),
    reactions: z.array(coupReactionSchema),
  }).optional(),
});
type S = z.infer<typeof schema>;
function copiesPerRole(seats: number) {
  return seats <= 6 ? 3 : seats <= 8 ? 4 : 5;
}
function botView(s: S, seat: number) {
  return {
    seat,
    hand: s.hands[seat].map(coupCardRole),
    coins: s.coins,
    influences: s.hands.map(hand => hand.length),
    shown: s.shown.map(hand => hand.map(coupCardRole)),
    copies: copiesPerRole(s.players.length),
    round: s.round,
    history: s.botHistory ?? [],
  };
}
function rememberBotEvent(s: S, seat: number, role: string, kind: CoupBotEvent["kind"]) {
  const cutoff = s.round - 2 * s.players.length;
  s.botHistory = (s.botHistory ?? []).filter(event => event.round >= cutoff
    && (event.seat !== seat || event.role !== role || event.kind !== kind));
  s.botHistory.push({ round: s.round, seat, role, kind });
}
function forgetBotHand(s: S, seat: number) {
  if (s.botHistory) s.botHistory = s.botHistory.filter(event => event.seat !== seat);
}
function reacting(s: S) {
  return s.phase === "claim" || s.phase === "block" || s.phase === "challenge-block";
}
function reactionScope(s: S) {
  return `${s.round}/${s.phase}`;
}
function expired(s: S) {
  return s.reactionDeadline !== undefined && Date.now() >= s.reactionDeadline;
}
function startReactionClock(s: S) {
  s.reactionDeadline = Date.now() + Number(s.reactionSeconds) * 1000;
}
function playDetails(s: S, actor: number) {
  return {
    action: names[s.action],
    actor,
    ...(s.target >= 0 && { target: s.target }),
    ...(claim[s.action] && { role: claim[s.action] }),
    ...(s.blocker >= 0 && { block: { seat: s.blocker, role: s.blockRole } }),
  };
}
function recordReaction(s: S, seat: number, kind: z.infer<typeof coupReactionSchema>["kind"], timedOut = false) {
  const play = s.lastPlay ??= { actor: s.actor, reactions: [] };
  play.reactions = play.reactions.filter(reaction => reaction.seat !== seat);
  play.reactions.push({ seat, kind, ...(timedOut && { timedOut: true }) });
}
function end(s: S) {
  s.actor = next(s, s.actor);
  s.turn = s.actor;
  s.phase = "action";
  s.queue = [];
  s.round++;
}
function wait(s: S, phase: string, queue: number[]) {
  s.phase = phase;
  s.queue = queue;
  s.turn = queue[0];
  startReactionClock(s);
}
function lose(s: S, seat: number, after: S["after"]) {
  s.phase = "loss";
  s.turn = seat;
  s.after = after;
}
/** Rank the winner first and then the eliminated seats from last to first. */
function classify(s: S) {
  s.winners.forEach((seat, index) => {
    s.players[seat].placement = index + 1;
  });
  let place = s.winners.length + 1;
  for (let index = s.eliminations.length - 1; index >= 0; index--) {
    const player = s.players[s.eliminations[index]];
    if (player && player.placement === undefined) player.placement = place++;
  }
  // States created before elimination tracking lack the order; still give every
  // non-winner a distinct placement once the match is over.
  for (const [seat, player] of s.players.entries()) {
    if (player.placement === undefined && !s.winners.includes(seat)) player.placement = place++;
  }
}
function hasTwoTargetInfluences(s: S, seat: number) {
  return s.action === "kill" && s.target === seat && s.hands[seat].length === 2;
}
function forcedDoubleLoss(s: S, seat: number) {
  if (s.turn !== seat || !hasTwoTargetInfluences(s, seat)) return false;
  if (s.phase === "loss") return s.after === "block" || s.after === "resolve";
  return s.phase === "answer-challenge" && s.challenge?.counter === true
    && s.blockRole === "Condessa" && !s.hands[seat].some(card => coupCardRole(card) === s.blockRole);
}
function revealLoss(s: S, seat: number, slot: number | "both", after: S["after"]) {
  s.turn = seat;
  s.after = after;
  const cards = slot === "both" ? s.hands[seat].splice(0) : s.hands[seat].splice(slot, 1);
  s.shown[seat].push(...cards);
  (s.cardEvents ??= []).push({ kind: "loss", seat, ...(slot === "both" && { count: 2 }) });
  for (const card of cards) log(s, `${s.players[seat].name} perdeu uma influência: ${coupCardRole(card)} · variante ${typeof card === "string" ? 1 : card.variant}.`);
  if (!s.hands[seat].length) {
    // A confirmed theft takes its coins before the eliminated target returns the rest.
    if (s.action === "steal" && s.target === seat && (after === "block" || after === "resolve")) steal(s);
    s.players[seat].active = false;
    s.coins[seat] = 0;
    if (!s.eliminations.includes(seat)) s.eliminations.push(seat);
    log(s, `${s.players[seat].name} ficou sem influência e saiu da disputa.`);
  }
  if (after === "blocked") logBlockHeld(s);
  const alive = s.players.flatMap((p, j) => (p.active ? [j] : []));
  if (alive.length === 1) {
    s.players[alive[0]].score = 1;
    finish(s, alive, `${s.players[alive[0]].name} venceu a partida.`);
    classify(s);
    return;
  }
  if (after === "block") offerBlock(s);
  else if (after === "resolve") resolve(s);
  else end(s);
}
function blocks(s: S) {
  return s.action === "aid"
    ? ["Duque"]
    : s.action === "steal"
      ? ["Capitão", "Embaixador"]
      : s.action === "kill"
        ? ["Condessa"]
        : [];
}
function steal(s: S) {
  const amount = Math.min(2, s.coins[s.target]);
  s.coins[s.target] -= amount;
  s.coins[s.actor] += amount;
  log(s, `${s.players[s.actor].name} roubou ${amount} ${amount === 1 ? "moeda" : "moedas"} de ${s.players[s.target].name}.`);
}
function resolve(s: S) {
  const { actor: a, target: t, action: k } = s;
  if (k === "kill" || k === "coup") {
    const target = s.players[t];
    if (target.active) {
      log(s, `${target.name} recebeu ${k === "kill" ? "o ataque" : "o golpe"} de ${s.players[a].name} e precisa revelar uma carta.`);
      return lose(s, t, "end");
    }
    log(s, `${s.players[a].name} ficou sem alvo para a ação (${names[k]}).`);
  }
  if (k === "steal" && s.players[t].active) steal(s);
  const gain = k === "tax" ? 3 : k === "aid" ? 2 : k === "income" ? 1 : 0;
  if (gain) {
    s.coins[a] += gain;
    log(s, `${s.players[a].name} recebeu ${gain} ${gain === 1 ? "moeda" : "moedas"} por ${names[k]}.`);
  }
  if (k === "exchange") {
    s.keep = s.hands[a].length;
    s.hands[a].push(...s.deck.splice(-2));
    s.cardEvents?.push({ kind: "draw", seat: a });
    s.phase = "exchange";
    s.turn = a;
    return;
  }
  end(s);
}
function offerBlock(s: S) {
  const eligible =
    s.action === "aid"
      ? others(s, s.actor)
      : s.target >= 0 && s.players[s.target].active
        ? [s.target]
        : [];
  if (!blocks(s).length || !eligible.length || s.defense === "pass") {
    resolve(s);
  } else if (s.defense !== undefined) {
    declareBlock(s, s.target, s.defense);
  } else {
    wait(s, "block", eligible);
  }
}
function declareBlock(s: S, seat: number, role: string) {
  s.blocker = seat;
  s.blockRole = role;
  rememberBotEvent(s, seat, role, "block");
  if (s.lastPlay) s.lastPlay.reactions = s.lastPlay.reactions.filter(reaction => reaction.seat !== seat);
  log(s, `${s.players[seat].name} bloqueou a ação de ${s.players[s.actor].name} (${names[s.action]}) com ${role}.`);
  wait(s, "challenge-block", others(s, seat));
}
function canDefendClaim(s: S, seat: number) {
  return s.phase === "claim" && s.target === seat && blocks(s).length > 0;
}
function proceed(s: S) {
  if (s.queue.length) {
    s.turn = s.queue[0];
    return;
  }
  delete s.reactionDeadline;
  if (s.phase === "claim") offerBlock(s);
  else if (s.phase === "block") resolve(s);
  else {
    logBlockHeld(s);
    end(s);
  }
}
function logBlockHeld(s: S) {
  log(s, `${s.players[s.blocker].name} manteve o bloqueio contra ${s.players[s.actor].name} (${names[s.action]}).`);
}
function accept(s: S, seat: number, timedOut = false) {
  const counter = s.phase === "challenge-block";
  const name = s.players[seat].name;
  const subject = counter
    ? `o bloqueio de ${s.players[s.blocker].name}`
    : `a ação de ${s.players[s.actor].name} (${names[s.action]})`;
  if (canDefendClaim(s, seat)) s.defense = "pass";
  recordReaction(s, seat, counter ? "accept-block" : "accept", timedOut);
  log(s, timedOut ? `${name} deixou passar ${subject} por tempo esgotado.` : `${name} permitiu ${subject}.`);
}
function challenge(s: S, seat: number) {
  const counter = s.phase === "challenge-block";
  const owner = counter ? s.blocker : s.actor;
  const role = counter ? s.blockRole : claim[s.action];
  log(s, `${s.players[seat].name} desafiou ${counter ? "o bloqueio" : "a ação"} de ${s.players[owner].name} e contestou o papel: ${role}.`);
  s.challenge = { challenger: seat, counter };
  s.queue = [];
  delete s.reactionDeadline;
  s.phase = "answer-challenge";
  s.turn = owner;
}

function reactionChoices(s: S, seat: number) {
  const options = [opt("pass", s.phase === "block" ? "Passar" : "Aceitar")];
  if (s.phase !== "block") options.push(opt("challenge", "Desafiar"));
  if (s.phase === "block" || canDefendClaim(s, seat)) {
    options.push(...blocks(s).map(role => opt("block:" + role, "Bloquear como " + role)));
  }
  return options;
}
function react(s: S, seat: number, kind: string, role: string) {
  if (kind === "challenge") {
    recordReaction(s, seat, s.phase === "challenge-block" ? "challenge-block" : "challenge");
    challenge(s, seat);
    return;
  }
  if (kind === "pass") accept(s, seat);
  else if (canDefendClaim(s, seat)) {
    // Finish challenges to the action before opening challenges to the defense.
    s.defense = role;
  } else return declareBlock(s, seat, role);
  s.queue = s.queue.filter(waiting => waiting !== seat);
  proceed(s);
}
function pendingBots(s: S) {
  return s.queue.filter(seat => s.players[seat].kind === "normal");
}
function reactAsBots(s: S) {
  const phase = s.phase;
  const counter = phase === "challenge-block";
  const declaration = phase === "block" ? undefined : {
    seat: counter ? s.blocker : s.actor,
    role: counter ? s.blockRole : claim[s.action],
    counter,
  };
  const replies = shuffled(pendingBots(s)).map(seat => ({
    seat,
    key: chooseCoupReaction(reactionChoices(s, seat), botView(s, seat), {
      action: s.action,
      actor: s.actor,
      target: s.target,
      claim: declaration,
    }),
  }));
  // Register simultaneous accepts before a challenge or block can close the window.
  for (const { seat, key } of replies) {
    if (key === "pass") react(s, seat, key, "");
  }
  for (const { seat, key } of replies) {
    if (s.phase !== phase) break;
    if (key === "pass") continue;
    const [kind, role] = key.split(":");
    react(s, seat, kind, role);
  }
}

function turnChoices(s: S, seat: number) {
  if (seat !== s.turn) return [];
  if (s.phase === "action") {
    const ops = s.coins[seat] >= 10
      ? ["coup"]
      : [
          "income",
          "aid",
          "tax",
          "exchange",
          "steal",
          ...(s.coins[seat] >= 3 ? ["kill"] : []),
          ...(s.coins[seat] >= 7 ? ["coup"] : []),
        ];
    return ops.flatMap(k =>
      ["kill", "coup", "steal"].includes(k)
        ? others(s, seat)
            .filter(target => k !== "steal" || s.coins[target] > 0)
            .map(target => opt(k + ":" + target, names[k] + " · " + s.players[target].name))
        : [opt(k, names[k] + (claim[k] ? " · " + claim[k] : ""))],
    );
  }
  if (s.phase !== "answer-challenge" && s.phase !== "loss" && s.phase !== "exchange") return [];
  const cards = s.hands[seat].map((card, index) => opt("card:" + index, coupCardRole(card)));
  if (!s.challenge) return cards;
  const role = s.challenge.counter ? s.blockRole : claim[s.action];
  const slot = cards.findIndex(card => card.label === role);
  if (slot < 0) return cards;
  return [...cards.filter(card => card.label !== role), opt("prove:" + slot, role)];
}
/**
 * With two hidden copies of the challenged role, proving is the only option.
 * Resolving it automatically would expose that both cards are the same role,
 * so the player confirms the proof instead.
 */
function duplicateProof(s: S, seat: number) {
  return s.phase === "answer-challenge" && s.hands[seat].length > 1;
}

export const coup: Rules<S> = {
  id: "coup",
  schema,
  setup: (people, options) => {
    const { reactionSeconds, variantCards } = coupOptionsSchema.parse(options);
    const copies = copiesPerRole(people.length);
    const deck = shuffled(roles.flatMap(role => Array.from({ length: copies }, (_, index): CoupCard => {
      const variant = index % 4 + 1;
      return variantCards && (variant === 2 || variant === 3 || variant === 4) ? { role, variant } : role;
    })));
    const state: S = {
      ...initial(people),
      phase: "action",
      hands: people.map(() => deck.splice(-2)),
      deck,
      coins: people.map((_, i) => (people.length === 2 && i === 0 ? 1 : 2)),
      shown: people.map(() => []),
      actor: 0,
      target: -1,
      action: "",
      queue: [],
      reactionSeconds,
      blocker: -1,
      blockRole: "",
      after: "end",
      keep: 0,
      eliminations: [],
    };
    log(state, `O baralho tem ${copies} cartas de cada personagem (${copies * roles.length} no total).`);
    return state;
  },
  screen: (s, i) => ({
    deadline: s.reactionDeadline,
    heading: (
      {
        action: "Escolha uma ação",
        claim: "Desafiar a influência?",
        block: "Declarar bloqueio?",
        "challenge-block": "Contestar o bloqueio?",
        "answer-challenge": "Responder ao desafio",
        loss: "Escolha a influência que será revelada",
        exchange: "Devolva duas cartas à corte",
        over: "Última família com influência",
      } as Record<string, string>
    )[s.phase],
    board: [
      "Tesouro da corte · moedas desta mesa",
      s.action && s.phase !== "action"
        ? "Última ação: " + names[s.action]
        : "Use Renda, Ajuda externa ou Golpe, ou declare uma ação de personagem.",
    ],
    privateInfo: i === null ? [] : s.hands[i].map(card => "Influência · " + coupCardRole(card)),
    coup: {
      deckCount: s.deck.length,
      ownHand: i === null ? [] : s.hands[i],
      ...(s.cardEvents?.length && { cardEvents: s.cardEvents }),
      ...(s.proofSlot !== undefined && s.cardEvents?.some(event => event.kind === "proof" && event.seat === i) && { proofSlot: s.proofSlot }),
      ...(s.returnSlot !== undefined && s.cardEvents?.some(event => event.kind === "return" && event.seat === i) && { returnSlot: s.returnSlot }),
      ...(s.action && s.phase !== "action" && s.phase !== "over" ? {
        pending: playDetails(s, s.actor),
      } : {}),
      ...(s.lastPlay ? {
        lastPlay: { ...playDetails(s, s.lastPlay.actor), reactions: s.lastPlay.reactions },
      } : {}),
      seats: s.shown.map((revealed, seat) => ({
        coins: s.coins[seat],
        hiddenCount: s.hands[seat].length,
        revealed,
      })),
    },
    details: s.shown.map(
      (r, j) =>
        s.coins[j] +
        " moedas · " +
        s.hands[j].length +
        " ocultas" +
        (r.length ? " · reveladas: " + r.map(coupCardRole).join(", ") : ""),
    ),
  }),
  choices: (s, i) => {
    if (reacting(s)) {
      if (!s.queue.includes(i) || (s.players[i].kind === "human" && expired(s))) return [];
      const scope = reactionScope(s);
      return reactionChoices(s, i).map(option => ({ ...option, key: `${option.key}@${scope}` }));
    }
    if (forcedDoubleLoss(s, i)) return [];
    const options = turnChoices(s, i);
    return options.length === 1 && !duplicateProof(s, i) ? [] : options;
  },
  move: (s, i, key) => {
    const [k, arg] = key.split("@", 1)[0].split(":");
    s.cardEvents = [];
    delete s.proofSlot;
    delete s.returnSlot;
    if (s.phase === "action") {
      s.action = k;
      s.target = arg === undefined ? -1 : Number(arg);
      s.blocker = -1;
      delete s.defense;
      s.lastPlay = { actor: i, reactions: [] };
      s.coins[i] -= k === "kill" ? 3 : k === "coup" ? 7 : 0;
      const target = s.players[s.target]?.name;
      const declarations: Record<string, string> = {
        income: "pediu Renda",
        aid: "pediu Ajuda externa",
        tax: "cobrou Imposto como Duque",
        steal: `tentou roubar de ${target} como Capitão`,
        exchange: "pediu para trocar cartas como Embaixador",
        kill: `pagou 3 moedas para assassinar ${target} como Assassino`,
        coup: `pagou 7 moedas para dar um golpe em ${target}`,
      };
      log(s, `${s.players[i].name} ${declarations[k]}.`);
      if (claim[k]) wait(s, "claim", others(s, i));
      else if (k === "aid") offerBlock(s);
      else resolve(s);
      return;
    }
    if (s.challenge) {
      const { challenger, counter } = s.challenge;
      delete s.challenge;
      if (k === "prove") {
        const slot = Number(arg);
        const card = s.hands[i][slot];
        const role = coupCardRole(card);
        s.deck = shuffled([...s.deck, card]);
        s.hands[i][slot] = s.deck.pop()!;
        forgetBotHand(s, i);
        s.cardEvents.push({ kind: "proof", seat: i, role, ...(typeof card !== "string" && { variant: card.variant }) });
        s.proofSlot = slot;
        log(s, `${s.players[i].name} venceu o desafio de ${s.players[challenger].name} e trocou a carta que mostrou: ${role} · variante ${typeof card === "string" ? 1 : card.variant}.`);
        if (!counter && hasTwoTargetInfluences(s, challenger)) revealLoss(s, challenger, "both", "end");
        else lose(s, challenger, counter ? "blocked" : "block");
        return;
      }
      rememberBotEvent(s, i, counter ? s.blockRole : claim[s.action], "concession");
      log(s, `${s.players[i].name} cedeu ao desafio de ${s.players[challenger].name}. ${counter ? "O bloqueio caiu." : "A ação foi anulada."}`);
      if (!counter && s.action === "kill") {
        s.coins[i] += 3;
        log(s, `${s.players[i].name} recuperou as 3 moedas do assassinato.`);
      }
      if (k === "lose-both") return revealLoss(s, i, "both", "end");
      lose(s, i, counter ? "resolve" : "end");
    }
    if (s.phase === "loss") {
      return k === "lose-both" ? revealLoss(s, i, "both", "end") : revealLoss(s, i, Number(arg), s.after);
    }
    if (s.phase === "exchange") {
      const slot = Number(arg);
      s.deck.push(...s.hands[i].splice(slot, 1));
      s.cardEvents.push({ kind: "return", seat: i });
      s.returnSlot = slot;
      if (s.hands[i].length === s.keep) {
        s.deck = shuffled(s.deck);
        forgetBotHand(s, i);
        log(s, `${s.players[i].name} concluiu a troca de cartas.`);
        end(s);
      }
      return;
    }
    if (k === "start-reactions") {
      startReactionClock(s);
      return;
    }
    if (k === "timeout" || (k === "bot-reactions" && expired(s))) {
      for (const seat of s.queue) accept(s, seat, true);
      s.queue = [];
      proceed(s);
      return;
    }
    if (k === "bot-reactions") return reactAsBots(s);
    react(s, i, k, arg);
  },
  systemAction: s => {
    if (reacting(s)) {
      if (s.reactionDeadline === undefined) return "start-reactions";
      // Keep the automatic key stable if the deadline passes between selection
      // and application. The move checks expiry before taking any bot replies.
      if (pendingBots(s).length) return "bot-reactions";
      if (expired(s)) return "timeout";
      return;
    }
    if (forcedDoubleLoss(s, s.turn)) return "lose-both";
    const options = turnChoices(s, s.turn);
    if (options.length === 1 && !duplicateProof(s, s.turn)) return options[0].key;
  },
  concurrentAction: action => action.game === "coup" && action.key.includes("@"),
  decisionKey: s => reacting(s) ? reactionScope(s) : s.round + ":" + s.step,
  bot: (options, s, seat) => s.phase === "action"
    ? chooseCoupAction(options, botView(s, seat), claim)
    : chooseCoupCard(options, botView(s, seat)),
};
