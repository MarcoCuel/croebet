import { z } from "zod";
import { coupActionLabels, coupCardEventSchema, coupReactionSchema } from "@croebet/shared";
import {
  base,
  initial,
  opt,
  shuffled,
  others,
  next,
  finish,
  log,
  choose,
  type Rules,
} from "./common.ts";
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
const reactionDurationMs = 15_000;
const schema = base.extend({
  deck: z.array(z.string()),
  hands: z.array(z.array(z.string())),
  shown: z.array(z.array(z.string())),
  coins: z.array(z.number()),
  actor: z.number(),
  target: z.number(),
  action: z.string(),
  queue: z.array(z.number()),
  reactionDeadline: z.number().int().positive().optional(),
  blocker: z.number(),
  blockRole: z.string(),
  defense: z.string().optional(),
  challenge: z.object({ challenger: z.number().int().nonnegative(), counter: z.boolean() }).optional(),
  after: z.enum(["end", "resolve", "blocked", "block", "retry"]),
  keep: z.number(),
  cardEvents: z.array(coupCardEventSchema).optional(),
  proofSlot: z.number().int().nonnegative().optional(),
  lastPlay: z.object({
    actor: z.number(),
    reactions: z.array(coupReactionSchema),
  }).optional(),
});
type S = z.infer<typeof schema>;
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
  s.reactionDeadline = Date.now() + reactionDurationMs;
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
function recordReaction(s: S, seat: number, kind: z.infer<typeof coupReactionSchema>["kind"]) {
  const play = s.lastPlay ??= { actor: s.actor, reactions: [] };
  play.reactions = play.reactions.filter(reaction => reaction.seat !== seat);
  play.reactions.push({ seat, kind });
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
}
function resolve(s: S) {
  const { actor: a, target: t, action: k } = s;
  if (k === "kill" || k === "coup") {
    if (s.players[t].active) return lose(s, t, "end");
  }
  if (k === "steal" && s.players[t].active) steal(s);
  if (k === "tax") s.coins[a] += 3;
  if (k === "income") s.coins[a]++;
  if (k === "aid") s.coins[a] += 2;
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
  if (s.lastPlay) s.lastPlay.reactions = s.lastPlay.reactions.filter(reaction => reaction.seat !== seat);
  log(s, s.players[seat].name + " bloqueou como " + role + ".");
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
  else end(s);
}
function accept(s: S, seat: number) {
  if (canDefendClaim(s, seat)) s.defense = "pass";
  recordReaction(s, seat, s.phase === "challenge-block" ? "accept-block" : "accept");
}
function challenge(s: S, seat: number) {
  const counter = s.phase === "challenge-block";
  const owner = counter ? s.blocker : s.actor;
  log(s, s.players[seat].name + " desafiou " + s.players[owner].name + ".");
  s.challenge = { challenger: seat, counter };
  s.queue = [];
  delete s.reactionDeadline;
  s.phase = "answer-challenge";
  s.turn = owner;
}
export const coup: Rules<S> = {
  id: "coup",
  schema,
  setup: (people) => {
    const b = initial(people),
      deck = shuffled([...roles, ...roles, ...roles]);
    return {
      ...b,
      phase: "action",
      hands: people.map(() => deck.splice(-2)),
      deck,
      coins: people.map((_, i) => (people.length === 2 && i === 0 ? 1 : 2)),
      shown: people.map(() => []),
      actor: 0,
      target: -1,
      action: "",
      queue: [],
      blocker: -1,
      blockRole: "",
      after: "end",
      keep: 0,
    };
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
    privateInfo: i === null ? [] : s.hands[i].map((v) => "Influência · " + v),
    coup: {
      deckCount: s.deck.length,
      ownHand: i === null ? [] : s.hands[i],
      ...(s.cardEvents?.length && { cardEvents: s.cardEvents }),
      ...(s.proofSlot !== undefined && s.cardEvents?.some(event => event.kind === "proof" && event.seat === i) && { proofSlot: s.proofSlot }),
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
        (r.length ? " · reveladas: " + r.join(", ") : ""),
    ),
  }),
  choices: (s, i) => {
    if (reacting(s)) {
      if (!s.queue.includes(i) || (s.players[i].kind === "human" && expired(s))) return [];
      const scope = reactionScope(s);
      const options = [opt(`pass@${scope}`, s.phase === "block" ? "Passar" : "Aceitar")];
      if (s.phase !== "block") options.push(opt(`challenge@${scope}`, "Desafiar"));
      if (s.phase === "block" || canDefendClaim(s, i)) {
        options.push(...blocks(s).map(role => opt(`block:${role}@${scope}`, "Bloquear como " + role)));
      }
      return options;
    }
    if (i !== s.turn || s.phase === "over") return [];
    if (s.phase === "action") {
      const ops =
        s.coins[i] >= 10
          ? ["coup"]
          : [
              "income",
              "aid",
              "tax",
              "exchange",
              "steal",
              ...(s.coins[i] >= 3 ? ["kill"] : []),
              ...(s.coins[i] >= 7 ? ["coup"] : []),
            ];
      return ops.flatMap((k) =>
        ["kill", "coup", "steal"].includes(k)
          ? others(s, i)
              .filter((t) => k !== "steal" || s.coins[t] > 0)
              .map((t) =>
                opt(k + ":" + t, names[k] + " · " + s.players[t].name),
              )
          : [opt(k, names[k] + (claim[k] ? " · " + claim[k] : ""))],
      );
    }
    if (s.challenge || s.phase === "loss" || s.phase === "exchange") {
      const cards = s.hands[i].map((v, n) => opt("card:" + n, v));
      if (!s.challenge) return cards;
      const role = s.challenge.counter ? s.blockRole : claim[s.action];
      const slot = s.hands[i].indexOf(role);
      if (slot >= 0) cards.push(opt("prove:" + slot, role));
      return cards;
    }
    return [];
  },
  move: (s, i, key) => {
    const [k, arg] = key.split("@", 1)[0].split(":");
    s.cardEvents = [];
    delete s.proofSlot;
    if (s.phase === "action") {
      s.action = k;
      s.target = arg === undefined ? -1 : Number(arg);
      s.blocker = -1;
      delete s.defense;
      s.lastPlay = { actor: i, reactions: [] };
      s.coins[i] -= k === "kill" ? 3 : k === "coup" ? 7 : 0;
      log(
        s,
        s.players[i].name +
          " declarou a ação " +
          names[k] +
          (s.target >= 0 ? " contra " + s.players[s.target].name : "") +
          ".",
      );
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
        const role = s.hands[i][slot];
        s.deck = shuffled([...s.deck, role]);
        s.hands[i][slot] = s.deck.pop()!;
        s.cardEvents.push({ kind: "proof", seat: i, role });
        s.proofSlot = slot;
        log(s, "Reivindicação comprovada: " + role + ".");
        lose(s, challenger, counter ? "blocked" : "block");
        return;
      }
      if (!counter && s.action === "kill") s.coins[i] += 3;
      lose(s, i, counter ? "resolve" : "end");
    }
    if (s.phase === "loss") {
      const [role] = s.hands[i].splice(Number(arg), 1);
      s.shown[i].push(role);
      s.cardEvents.push({ kind: "loss", seat: i });
      log(s, s.players[i].name + " revelou " + role + ".");
      if (!s.hands[i].length) {
        if (s.after === "resolve" && s.action === "steal" && s.target === i) steal(s);
        s.players[i].active = false;
        s.coins[i] = 0;
      }
      const alive = s.players.flatMap((p, j) => (p.active ? [j] : []));
      if (alive.length === 1) {
        s.players[alive[0]].score = 1;
        finish(s, alive, "Fim da disputa de influência.");
        return;
      }
      if (s.after === "block") offerBlock(s);
      else if (s.after === "resolve") resolve(s);
      else end(s);
      return;
    }
    if (s.phase === "exchange") {
      s.deck.push(...s.hands[i].splice(Number(arg), 1));
      if (s.hands[i].length === s.keep) {
        s.deck = shuffled(s.deck);
        end(s);
      }
      return;
    }
    if (k === "start-reactions") {
      startReactionClock(s);
      return;
    }
    if (k === "timeout") {
      for (const seat of s.queue) accept(s, seat);
      s.queue = [];
      proceed(s);
      return;
    }
    if (k === "pass") {
      accept(s, i);
      s.queue = s.queue.filter(seat => seat !== i);
      proceed(s);
      return;
    }
    if (k === "challenge") {
      recordReaction(s, i, s.phase === "challenge-block" ? "challenge-block" : "challenge");
      challenge(s, i);
      return;
    }
    if (canDefendClaim(s, i)) {
      // Finish challenges to the action before opening challenges to the defense.
      s.defense = arg;
      s.queue = s.queue.filter(seat => seat !== i);
      proceed(s);
      return;
    }
    declareBlock(s, i, arg);
  },
  systemAction: s => {
    if (!reacting(s)) return undefined;
    if (s.reactionDeadline === undefined) return "start-reactions";
    if (expired(s)) return "timeout";
  },
  botSeat: s => reacting(s) ? s.queue.find(seat => s.players[seat].kind === "normal") : undefined,
  concurrentAction: action => action.game === "coup" && action.key.includes("@"),
  decisionKey: s => reacting(s) ? reactionScope(s) : s.round + ":" + s.step,
  bot: (options) => {
    const proof = options.find((option) => option.key.startsWith("prove:"));
    if (proof) return proof;
    const coups = options.filter((o) => o.key.startsWith("coup:"));
    return choose(coups.length ? coups : options);
  },
};
