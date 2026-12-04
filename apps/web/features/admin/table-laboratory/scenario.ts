import { soloColors, type LoveView, type SocialView, type SoloCard, type SoloView } from "@croebet/shared";

export const tablePresets = {
  coup: { label: "Coup", players: 10, maxHand: 4, localCards: 2, otherCards: 2, deck: 7 },
  solo: { label: "Solo", players: 10, maxHand: 30, localCards: 7, otherCards: 7, deck: 79 },
  "love-letter": { label: "Love Letter", players: 6, maxHand: 3, localCards: 2, otherCards: 1, deck: 16 },
};

export type PreviewGame = keyof typeof tablePresets;
export type TableScenario = {
  game: PreviewGame;
  players: number;
  view: "spectator" | "player";
  seat: number;
  turn: number;
  localCards: number;
  otherCards: number;
  deck: number;
  publicCards: boolean;
};

export const initialTableScenario: TableScenario = {
  game: "coup", players: 4, view: "spectator", seat: 0, turn: 0,
  localCards: tablePresets.coup.localCards, otherCards: tablePresets.coup.otherCards,
  deck: tablePresets.coup.deck, publicCards: false,
};

export function previewPlayer(seat: number) {
  return { name: `Jogador ${seat + 1}`, kind: "normal" as const };
}

function previewPlayers(scenario: TableScenario) {
  const viewer = scenario.view === "player" ? scenario.seat : undefined;
  return Array.from({ length: scenario.players }, (_, seat) => ({
    ...previewPlayer(seat), seat, local: seat === viewer,
    handCount: seat === viewer ? scenario.localCards : scenario.otherCards,
  }));
}

const influences = ["Duque", "Capitão", "Condessa", "Embaixador", "Assassino"];

export function coupPreview(scenario: TableScenario): SocialView & { coup: NonNullable<SocialView["coup"]> } {
  const players = previewPlayers(scenario);
  return {
    game: "coup", phase: "action", round: 1, step: 0, turn: scenario.turn, winners: [], log: [],
    heading: "", board: [], images: [], locations: [], notes: [], hand: [], choices: [], deadline: null,
    players: players.map(player => ({ ...previewPlayer(player.seat), score: 0, active: true, detail: "" })),
    coup: {
      deckCount: scenario.deck,
      ownHand: Array.from({ length: players.find(player => player.local)?.handCount ?? 0 }, (_, index) => influences[index]),
      seats: players.map(({ handCount, seat }) => ({
        coins: 2 + seat % 3, hiddenCount: handCount,
        revealed: scenario.publicCards ? [influences[seat % influences.length]] : [],
      })),
    },
  };
}

function soloCard(owner: number | "discard", index: number): SoloCard {
  return { id: `preview-${owner}-${index}`, kind: "number", color: soloColors[index % soloColors.length], number: index % 9 + 1 };
}

export function soloPreview(scenario: TableScenario): SoloView {
  const discard = scenario.publicCards ? [soloCard("discard", 0)] : [];
  return {
    game: "solo", mode: "single", round: 1, turn: scenario.turn, phase: "playing", move: null, direction: 1,
    activeColor: discard[0]?.color ?? null, deckCount: scenario.deck, discard, penalty: 0,
    penaltyKind: null, pendingCall: null, drawn: false, winners: [], log: [], legalActions: [],
    players: previewPlayers(scenario).map(({ seat, name, kind, local, handCount }) => ({
      name, kind, handCount, points: 0,
      hand: local ? Array.from({ length: handCount }, (_, index) => soloCard(seat, index)) : null,
    })),
  };
}

export function lovePreview(scenario: TableScenario): LoveView {
  return {
    mode: "modern", round: 1, turn: scenario.turn, phase: "playing", deckCount: scenario.deck,
    removed: [], winners: [], log: [], pending: false, inspection: null, privateInfo: [], legalActions: [],
    players: previewPlayers(scenario).map(({ seat, name, kind, local, handCount }) => ({
      name, kind, handCount, protected: false, out: false, tokens: seat % 3,
      hand: local ? Array.from({ length: handCount }, (_, index) => 2 + index) : null,
      discard: scenario.publicCards ? [seat % 10] : [],
    })),
  };
}
