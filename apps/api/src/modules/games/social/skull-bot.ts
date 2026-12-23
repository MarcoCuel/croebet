import { randomInt } from "node:crypto";
import type { Choice, SkullCard } from "@croebet/shared";
import { choose } from "./common.ts";

export type SkullBotView = {
  seat: number;
  phase: string;
  round: number;
  bid: number;
  challenger: number | null;
  ownCards: readonly SkullCard[];
  ownStack: readonly SkullCard[];
  scores: readonly number[];
  active: readonly boolean[];
  stackCounts: readonly number[];
  remaining: readonly number[];
  passed: readonly boolean[];
  bids: readonly number[];
  revealed: readonly (readonly SkullCard[])[];
};

type Profile = {
  openSkullPct: number;
  placeSkullPct: number;
  openBidBasePct: number;
  bidThreshold: number;
  jumpBidPct: number;
};

const profiles: readonly Profile[] = [
  // Equilibrado
  { openSkullPct: 24, placeSkullPct: 26, openBidBasePct: 38, bidThreshold: 0.52, jumpBidPct: 28 },
  // Armadilha: planta caveira com mais frequência e pesca desafiantes
  { openSkullPct: 36, placeSkullPct: 40, openBidBasePct: 26, bidThreshold: 0.60, jumpBidPct: 18 },
  // Ousado: pressiona no leilão e contesta lances baixos
  { openSkullPct: 14, placeSkullPct: 18, openBidBasePct: 50, bidThreshold: 0.42, jumpBidPct: 42 },
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const actionOf = (option: Choice) => option.key.split("@")[0];
const findAction = (options: Choice[], action: string) => options.find(option => actionOf(option) === action);
const profileFor = (view: SkullBotView) => profiles[view.seat % profiles.length];
const totalOnTable = (view: SkullBotView) =>
  view.stackCounts.reduce((sum, count) => sum + count, 0) + view.revealed.reduce((sum, cards) => sum + cards.length, 0);

function skullCarryChance(remaining: number) {
  if (remaining >= 4) return 1;
  if (remaining === 3) return 0.85;
  if (remaining === 2) return 0.72;
  if (remaining === 1) return 0.55;
  return 0;
}

function opponentSkullInStackChance(view: SkullBotView, target: number) {
  const count = view.stackCounts[target];
  if (count <= 0 || !view.active[target]) return 1;
  const remaining = view.remaining[target];
  const shownFlowers = view.revealed[target].length;
  const hiddenLeft = Math.max(count, remaining - shownFlowers);
  let chance = skullCarryChance(remaining) * (count / hiddenLeft);
  const playerBid = view.bids[target] ?? 0;
  const committed = count + shownFlowers;
  if (playerBid >= committed && committed > 0) chance *= 0.25;
  else if (playerBid > 0) chance *= 0.48;
  else if (view.passed[target] && view.bid > 0) chance *= view.bid <= 2 ? 1.28 : 1.12;
  return clamp(chance, 0.04, 0.96);
}

function opponentTopFlowerChance(view: SkullBotView, target: number) {
  const count = view.stackCounts[target];
  if (count <= 0) return 0;
  return clamp(1 - opponentSkullInStackChance(view, target) / count, 0.04, 0.96);
}

function successProbability(view: SkullBotView, targetBid: number) {
  if (view.ownStack.includes("skull")) return 0;
  const ownFlowers = view.ownStack.length;
  let need = targetBid - ownFlowers;
  if (need <= 0) return 1;

  const opponents = view.stackCounts.flatMap((count, seat) =>
    seat !== view.seat && view.active[seat] && count > 0
      ? [{ count, taken: 0, pSkull: opponentSkullInStackChance(view, seat) }]
      : [],
  );

  let probability = 1;
  while (need > 0) {
    let bestIndex = -1;
    let bestFactor = 0;
    for (let i = 0; i < opponents.length; i++) {
      const opp = opponents[i];
      if (opp.taken >= opp.count) continue;
      const before = 1 - (opp.taken / opp.count) * opp.pSkull;
      const after = 1 - ((opp.taken + 1) / opp.count) * opp.pSkull;
      const factor = before > 0 ? after / before : 0;
      if (factor > bestFactor) {
        bestFactor = factor;
        bestIndex = i;
      }
    }
    if (bestIndex < 0) return 0;
    opponents[bestIndex].taken++;
    probability *= clamp(bestFactor, 0.01, 1);
    need--;
  }
  return probability;
}

function pickBidOption(options: Choice[], view: SkullBotView, minBid: number, maxBid: number, profile: Profile) {
  if (view.ownStack.includes("skull")) {
    return findAction(options, `bid:${minBid}`) ?? options[0];
  }
  const ownFlowers = view.ownStack.length;
  const preferredSafe = clamp(ownFlowers, minBid, maxBid);
  let target = minBid;
  if (preferredSafe > minBid && randomInt(100) < 65) target = preferredSafe;
  else if (minBid + 1 <= maxBid && successProbability(view, minBid + 1) >= profile.bidThreshold && randomInt(100) < profile.jumpBidPct) {
    target = minBid + 1;
  }
  if (target < ownFlowers && ownFlowers <= maxBid && randomInt(100) < 35) target = ownFlowers;
  return findAction(options, `bid:${target}`) ?? findAction(options, `bid:${minBid}`) ?? options[0];
}

function chooseOpening(options: Choice[], view: SkullBotView, profile: Profile) {
  const flower = findAction(options, "place:flower");
  const skull = findAction(options, "place:skull");
  if (!skull) return flower ?? options[0];
  if (!flower) return skull;

  const rivalMatchPoint = view.scores.some((score, seat) => seat !== view.seat && view.active[seat] && score === 1);
  let skullChance = profile.openSkullPct;
  if (rivalMatchPoint) skullChance += 15;
  if (view.scores[view.seat] === 1 && profile !== profiles[1]) skullChance -= 8;
  if (view.ownCards.length <= 2) skullChance += 10;
  return randomInt(100) < clamp(skullChance, 8, 55) ? skull : flower;
}

function choosePlacing(options: Choice[], view: SkullBotView, profile: Profile) {
  const flower = findAction(options, "place:flower");
  const skull = findAction(options, "place:skull");
  const total = totalOnTable(view);
  const minBid = Math.max(1, view.bid + 1);
  const hasBid = minBid <= total && Boolean(findAction(options, `bid:${minBid}`));
  const ownHasSkull = view.ownStack.includes("skull");

  if (!flower && !skull) return pickBidOption(options, view, minBid, total, profile);

  if (ownHasSkull) {
    if (flower) return flower;
    if (skull) return skull;
    return options[0];
  }

  const activeCount = view.active.filter(Boolean).length;
  const ownFlowers = view.ownStack.length;
  const rivalMatchPoint = view.scores.some((score, seat) => seat !== view.seat && view.active[seat] && score === 1);
  const nextBidChance = hasBid ? successProbability(view, minBid) : 0;

  let bidChance = profile.openBidBasePct;
  if (ownFlowers >= 2) bidChance += 24;
  if (ownFlowers >= 3) bidChance += 20;
  if (total >= activeCount * 2 + 1) bidChance += 18;
  if (total >= activeCount * 3) bidChance += 22;
  if (view.scores[view.seat] === 1 && ownFlowers >= 2) bidChance += 18;
  if (nextBidChance < 0.35) bidChance -= 20;
  bidChance = clamp(bidChance, 10, 92);

  if (hasBid && randomInt(100) < bidChance) {
    return pickBidOption(options, view, minBid, total, profile);
  }

  if (skull && flower) {
    let skullChance = profile.placeSkullPct;
    if (rivalMatchPoint) skullChance += 15;
    if (view.ownCards.length <= 2) skullChance += 10;
    if (ownFlowers >= 2) skullChance += 6;
    return randomInt(100) < clamp(skullChance, 10, 62) ? skull : flower;
  }

  return flower ?? skull ?? options[0];
}

function chooseBidding(options: Choice[], view: SkullBotView, profile: Profile) {
  const pass = findAction(options, "pass") ?? options[options.length - 1];
  const minBid = view.bid + 1;
  const maxBid = totalOnTable(view);
  if (minBid > maxBid || !findAction(options, `bid:${minBid}`)) return pass;
  if (view.ownStack.includes("skull")) return pass;

  const challenger = view.challenger;
  const challengerFreeWin = challenger !== null && view.bid <= view.stackCounts[challenger];
  const challengerMatchPoint = challenger !== null && view.scores[challenger] === 1;
  const pNext = successProbability(view, minBid);

  let threshold = profile.bidThreshold;
  if (challengerFreeWin) threshold -= 0.16;
  if (challengerMatchPoint) threshold -= 0.18;
  if (view.scores[view.seat] === 1 && pNext >= 0.48) threshold -= 0.08;
  if (view.ownCards.length === 1 && !(challengerFreeWin && challengerMatchPoint)) threshold += 0.15;
  threshold = clamp(threshold, 0.18, 0.85);

  const desperateDefense = challengerFreeWin && challengerMatchPoint && (pNext >= 0.2 || randomInt(100) < 75);
  if (!desperateDefense && pNext < threshold) return pass;

  return pickBidOption(options, view, minBid, maxBid, profile);
}

function chooseReveal(options: Choice[], view: SkullBotView) {
  if (options.length === 1) return options[0];
  const scored = options.map(option => {
    const target = Number(actionOf(option).split(":")[1]);
    return { option, chance: opponentTopFlowerChance(view, target) };
  });
  const best = Math.max(...scored.map(entry => entry.chance));
  const finalists = scored.filter(entry => entry.chance >= best - 0.08).map(entry => entry.option);
  return choose(finalists);
}

function chooseLoss(options: Choice[], view: SkullBotView) {
  const flower = findAction(options, "lose:flower");
  const skull = findAction(options, "lose:skull");
  if (!flower || !skull) return options[0];
  // Usually keep the skull for future traps; with only two discs left, keeping both flowers can win faster.
  const dropSkullPct = view.ownCards.length <= 2 ? 35 : 15;
  return randomInt(100) < dropSkullPct ? skull : flower;
}

function chooseStarter(options: Choice[], view: SkullBotView) {
  const scored = options.map(option => {
    const target = Number(actionOf(option).split(":")[1]);
    return { option, score: view.scores[target], remaining: view.remaining[target] };
  });
  const minScore = Math.min(...scored.map(entry => entry.score));
  const lowestScore = scored.filter(entry => entry.score === minScore);
  const minRemaining = Math.min(...lowestScore.map(entry => entry.remaining));
  return choose(lowestScore.filter(entry => entry.remaining === minRemaining).map(entry => entry.option));
}

export function chooseSkullBotMove(options: Choice[], view: SkullBotView): Choice {
  if (options.length <= 1) return options[0];
  const profile = profileFor(view);
  if (view.phase === "opening") return chooseOpening(options, view, profile);
  if (view.phase === "placing") return choosePlacing(options, view, profile);
  if (view.phase === "bidding") return chooseBidding(options, view, profile);
  if (view.phase === "revealing") return chooseReveal(options, view);
  if (view.phase === "loss") return chooseLoss(options, view);
  if (view.phase === "starter") return chooseStarter(options, view);
  return choose(options);
}
