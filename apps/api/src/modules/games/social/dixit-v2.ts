import { z } from "zod";
import { dixitDeckSnapshotSchema, dixitHandSize, dixitMinimumCards, dixitTargetScore } from "@croebet/shared";
import { base, choose, finish, high, initial, log, next, opt, shuffled, type Rules } from "./common.ts";

const schema = base.extend({
  manifest: dixitDeckSnapshotSchema,
  deck: z.array(z.number().int()),
  hands: z.array(z.array(z.number().int())),
  story: z.number().int(),
  clue: z.string(),
  entries: z.array(z.object({ seat: z.number().int(), slot: z.number().int() })),
  votes: z.array(z.number().int()),
  gains: z.array(z.object({ base: z.number().int(), bonus: z.number().int() })),
  manual: z.boolean(),
  revealDeadline: z.number().nullable(),
});
type State = z.infer<typeof schema>;
const revealMs = 12_000;
const key = (s: State, phase: "clue" | "submit" | "vote", value: number | number[]) => `${phase}:${s.round}:${value}`;
const authors = (s: State) => new Set(s.entries.map(entry => entry.seat));
const reveal = (s: State) => s.phase === "reveal" || s.phase === "over";

function choices(s: State, seat: number) {
  const hand = s.hands[seat];
  if (s.phase === "clue" && seat === s.story) {
    return hand.map(slot => opt(key(s, "clue", slot), "Enviar pista", { input: "Sua pista" }));
  }
  if (s.phase === "submit" && seat !== s.story && !authors(s).has(seat)) {
    if (s.players.length === 3) {
      return hand.flatMap((first, index) => hand.slice(index + 1).map(second =>
        opt(key(s, "submit", [first, second]), "Enviar cartas")));
    }
    return hand.map(slot => opt(key(s, "submit", slot), "Enviar carta"));
  }
  if (s.phase === "vote" && seat !== s.story && s.votes[seat] === -1) {
    return s.entries.flatMap((entry, index) => entry.seat === seat ? [] : [opt(key(s, "vote", index), "Confirmar voto")]);
  }
  return [];
}

function score(s: State) {
  const answer = s.entries.findIndex(entry => entry.seat === s.story);
  const hits = s.votes.filter(vote => vote === answer).length;
  const some = hits > 0 && hits < s.players.length - 1;
  s.gains = s.players.map((player, seat) => {
    const base = seat === s.story ? (some ? 3 : 0) : (some ? (s.votes[seat] === answer ? 3 : 0) : 2);
    const bonus = seat === s.story ? 0 : s.votes.filter(vote => vote >= 0 && s.entries[vote].seat === seat).length;
    player.score += base + bonus;
    return { base, bonus };
  });
  log(s, `A carta ${answer + 1} era de ${s.players[s.story].name}. ${hits} acerto(s).`);
  s.phase = "reveal";
  s.revealDeadline = s.manual ? null : Date.now() + revealMs;
}

function advance(s: State) {
  s.revealDeadline = null;
  if (s.players.some(player => player.score >= dixitTargetScore)) {
    finish(s, high(s), "Fim da galeria. Vence a maior pontuação.");
    return;
  }
  if (s.deck.length < s.entries.length) {
    finish(s, high(s), "O monte terminou. Vence a maior pontuação.");
    return;
  }
  for (const hand of s.hands) {
    hand.push(...s.deck.splice(0, dixitHandSize(s.players.length) - hand.length));
  }
  s.story = next(s, s.story);
  s.turn = s.story;
  s.phase = "clue";
  s.clue = "";
  s.entries = [];
  s.votes.fill(-1);
  s.gains = [];
  s.round++;
}

export const dixitV2: Rules<State> = {
  id: "dixit",
  schema,
  setup: (people, _options, input) => {
    const manifest = dixitDeckSnapshotSchema.parse(input?.content);
    if (manifest.cards.length < dixitMinimumCards(people.length)) throw Error("Baralho insuficiente.");
    const deck = shuffled(manifest.cards.map((_, slot) => slot));
    return {
      ...initial(people),
      manifest,
      phase: "clue",
      hands: people.map(() => deck.splice(0, dixitHandSize(people.length))),
      deck,
      story: 0,
      clue: "",
      entries: [],
      votes: people.map(() => -1),
      gains: [],
      manual: !!input?.onlyBots,
      revealDeadline: null,
    };
  },
  choices,
  screen: (s, viewer) => {
    const card = (slot: number) => ({ ...s.manifest.cards[slot], slot });
    const revealed = reveal(s);
    const clueEntry = s.phase === "submit" && viewer === s.story ? s.entries.find(entry => entry.seat === s.story) : undefined;
    const ready = s.phase === "submit" ? [...authors(s)].sort((a, b) => a - b)
      : s.phase === "vote" ? s.votes.flatMap((vote, seat) => vote >= 0 ? [seat] : []) : [];
    return {
      heading: "Galeria",
      deadline: s.revealDeadline,
      dixit: {
        storyteller: s.story,
        clue: s.clue,
        ...(clueEntry && { submittedClueCard: card(clueEntry.slot) }),
        hand: viewer === null || s.phase === "over" ? [] : s.hands[viewer].map(card),
        gallery: s.phase === "vote" || revealed ? s.entries.map((entry, idx) => ({
          ...card(entry.slot),
          ...(entry.seat === viewer ? { own: true as const } : {}),
          ...(revealed ? {
            author: entry.seat,
            voters: s.votes.flatMap((vote, seat) => vote === idx ? [seat] : []),
          } : {}),
        })) : [],
        ready,
        ownVote: viewer !== null && s.votes[viewer] >= 0 ? s.votes[viewer] : null,
        gains: s.gains,
      },
    };
  },
  move: (s, seat, action, text) => {
    if (s.phase === "reveal") {
      advance(s);
      return;
    }
    const value = action.split(":")[2];
    if (s.phase === "vote") {
      s.votes[seat] = Number(value);
      if (s.votes.every((vote, i) => i === s.story || vote >= 0)) score(s);
      return;
    }
    if (s.phase === "clue") {
      s.clue = text;
      log(s, `${s.players[seat].name} deu a pista “${text}”.`);
    }
    const slots = value.split(",").map(Number);
    s.hands[seat] = s.hands[seat].filter(slot => !slots.includes(slot));
    s.entries.push(...slots.map(slot => ({ seat, slot })));
    if (authors(s).size === s.players.length) {
      s.entries = shuffled(s.entries);
      s.phase = "vote";
    } else {
      s.phase = "submit";
    }
  },
  concurrentAction: action => /^(?:submit|vote):/.test(action.key),
  decisionKey: s => `${s.round}:${s.phase}`,
  botSeat: s => s.players.findIndex((player, seat) => player.kind !== "human" && choices(s, seat).length > 0),
  systemAction: s => s.phase === "reveal" && (s.revealDeadline === null || Date.now() >= s.revealDeadline) ? "next" : undefined,
  bot: options => {
    const selected = choose(options);
    return {
      key: selected.key,
      ...(selected.input ? { text: choose(["Entre dois mundos", "Quase em casa", "O tempo perdeu a hora"].map(text => opt(text, text))).key } : {}),
    };
  },
};
