import { randomInt } from "node:crypto";
import type { Choice } from "@croebet/shared";
import { choose } from "./common.ts";

export type CoupBotEvent = {
  round: number;
  seat: number;
  role: string;
  kind: "block" | "concession";
};

type CoupBotView = {
  seat: number;
  hand: readonly string[];
  coins: readonly number[];
  influences: readonly number[];
  shown: readonly (readonly string[])[];
  copies: number;
  round: number;
  history: readonly CoupBotEvent[];
};

type CoupBotPlay = {
  action: string;
  actor: number;
  target: number;
  claim?: { seat: number; role: string; counter: boolean };
};

function unseen(view: CoupBotView, role: string) {
  return view.copies - [view.hand, ...view.shown]
    .reduce((count, cards) => count + cards.filter(card => card === role).length, 0);
}

function remembers(view: CoupBotView, kind: CoupBotEvent["kind"], seat: number, role: string) {
  return view.history.some(event => event.kind === kind && event.seat === seat && event.role === role
    && view.round - event.round <= 2 * view.influences.length);
}

function mayBlock(view: CoupBotView, seat: number, role: string) {
  return unseen(view, role) > 0 && remembers(view, "block", seat, role)
    && !remembers(view, "concession", seat, role);
}

const stealBlockers = ["Capitão", "Embaixador"];

function facingDecisiveCoup(view: CoupBotView, rival: number, rivalCoins: number) {
  return view.hand.length === 1 && rivalCoins >= 7
    && view.influences.filter(count => count > 0).length === 2 && view.influences[rival] > 0;
}

function canStopNextCoup(view: CoupBotView, rival: number, rivalCoins: number, coins: number) {
  const lastRivalInfluence = view.influences[rival] === 1;
  return (lastRivalInfluence && coins >= 7)
    || (lastRivalInfluence && coins >= 3 && view.hand.includes("Assassino") && unseen(view, "Condessa") <= 0)
    || (rivalCoins < 9 && coins < 10 && view.hand.includes("Capitão")
      && stealBlockers.every(role => unseen(view, role) <= 0));
}

export function chooseCoupReaction(options: Choice[], view: CoupBotView, play: CoupBotPlay) {
  const blocks = options.filter(option => option.key.startsWith("block:"));
  const honestBlock = blocks.find(option => view.hand.includes(option.key.slice("block:".length)));
  if (honestBlock) return honestBlock.key;

  const claim = play.claim;
  const remaining = claim ? unseen(view, claim.role) : 0;
  if (claim && remaining <= 0) return "challenge";

  const targeted = play.target === view.seat;
  const directlyAffected = claim?.counter ? play.actor === view.seat : targeted;
  const lethalAssassination = targeted && play.action === "kill" && view.hand.length === 1;
  const heldCoins = view.coins[view.seat];
  const actorCoins = view.coins[play.actor];
  const stolen = play.action === "steal" && targeted ? Math.min(2, heldCoins) : 0;
  const gain = play.action === "tax" ? 3 : play.action === "aid" ? 2 : stolen;
  const passingEnablesCoup = !claim?.counter && gain > 0
    && (actorCoins < 7 || (stolen > 0 && canStopNextCoup(view, play.actor, actorCoins, heldCoins)))
    && facingDecisiveCoup(view, play.actor, actorCoins + gain)
    && !canStopNextCoup(view, play.actor, actorCoins + gain, heldCoins - stolen);
  if (passingEnablesCoup) {
    const bluff = blocks.find(option => unseen(view, option.key.slice("block:".length)) > 0);
    if (bluff) return bluff.key;
    if (claim) return "challenge";
  }
  if (claim?.counter && directlyAffected && play.action === "steal"
      && facingDecisiveCoup(view, claim.seat, view.coins[claim.seat])
      && (view.coins[claim.seat] < 9 || view.influences[claim.seat] === 1)) return "challenge";

  if (claim && directlyAffected && remembers(view, "concession", claim.seat, claim.role)
      && (view.hand.length > 1 || lethalAssassination)) return "challenge";

  if (lethalAssassination && blocks.length) {
    // Passing loses the last influence. Try a plausible block before a blind challenge.
    const bluff = blocks.find(option => unseen(view, option.key.slice("block:".length)) > 0);
    return bluff?.key ?? (claim ? "challenge" : "pass");
  }

  const consequential = directlyAffected || (play.action === "tax" && actorCoins >= 4);
  if (claim && consequential && view.hand.length > 1) {
    const suspicious = remembers(view, "concession", claim.seat, claim.role);
    const chance = suspicious ? 25 : remaining === 1 ? 20 : 0;
    if (chance && randomInt(100) < chance) return "challenge";
  }
  return "pass";
}

function cardValue(view: CoupBotView, role: string) {
  const coins = view.coins[view.seat];
  switch (role) {
    case "Duque": return coins < 7 ? 8 : 6;
    case "Assassino": return coins >= 3 ? 7 : 4;
    case "Capitão": return 6;
    case "Condessa": return view.coins.some((amount, seat) => seat !== view.seat && amount >= 3) ? 7 : 4;
    default: return 5;
  }
}

function attackValue(view: CoupBotView, target: number) {
  const lastInfluence = view.influences[target] === 1;
  const wins = lastInfluence && view.influences.filter(count => count > 0).length === 2;
  return (wins ? 8 : lastInfluence ? 3 : 0) + (view.coins[target] >= 7 ? 4 : view.coins[target] >= 5 ? 2 : 0);
}

function actionScore(view: CoupBotView, action: string, target: number) {
  const coins = view.coins[view.seat];
  const reachesCoup = (gain: number) => coins < 7 && coins + gain >= 7 ? 2 : 0;
  switch (action) {
    case "income": return 4 + reachesCoup(1);
    case "aid": return unseen(view, "Duque") <= 0 ? 7 + reachesCoup(2)
      : view.influences.some((count, seat) => seat !== view.seat && count > 0 && mayBlock(view, seat, "Duque")) ? 2 : 5;
    case "tax": return (view.hand.includes("Duque") ? 10 : 7) + reachesCoup(3);
    case "exchange": return view.hand.every(role => cardValue(view, role) <= 6)
      || new Set(view.hand).size < view.hand.length ? 6 : 3;
    case "steal": {
      const amount = Math.min(2, view.coins[target]);
      const stopsCoup = view.coins[target] >= 7 && view.coins[target] - amount < 7;
      const hasBlocked = stealBlockers.some(role => mayBlock(view, target, role));
      return 5 + amount + reachesCoup(amount) + (stopsCoup ? 4 : 0) - (hasBlocked ? 6 : 0);
    }
    case "kill": return mayBlock(view, target, "Condessa") ? 2
      : 9 + attackValue(view, target) + (unseen(view, "Condessa") <= 0 ? 5 : 0);
    case "coup": return 16 + attackValue(view, target);
    default: return 0;
  }
}

export function chooseCoupAction(options: Choice[], view: CoupBotView, roles: Readonly<Record<string, string>>) {
  const ownCoins = view.coins[view.seat];
  const taxWinsRace = ownCoins >= 4 && ownCoins < 6 && view.influences.some(
    (count, seat) => seat !== view.seat && count > 0 && view.coins[seat] >= 4 && view.coins[seat] < 7,
  );
  const bluffRoll = randomInt(100);
  const actions = new Map<string, { score: number; options: Choice[] }>();
  for (const option of options) {
    const [action, targetKey] = option.key.split(":");
    const target = Number(targetKey);
    const rivalCoins = view.coins[target];
    const mustStopCoup = action === "steal" && rivalCoins < 9 && facingDecisiveCoup(view, target, rivalCoins);
    if (action === "steal" && !mustStopCoup && stealBlockers.some(role => mayBlock(view, target, role))) continue;
    const role = roles[action];
    if (role && !view.hand.includes(role)) {
      const usefulBluff = action === "tax" || (action === "steal" && rivalCoins >= 7 && rivalCoins < 9);
      const bluffChance = mustStopCoup ? 100 : action === "tax" && taxWinsRace ? 25 : view.hand.length > 1 ? 18 : 6;
      if (!usefulBluff || bluffRoll >= bluffChance || unseen(view, role) <= 0) continue;
    }
    const score = actionScore(view, action, target) + (mustStopCoup ? 8 : 0);
    const best = actions.get(action);
    if (!best || score > best.score) actions.set(action, { score, options: [option] });
    else if (score === best.score) best.options.push(option);
  }
  const ranked = [...actions.values()];
  const bestScore = Math.max(...ranked.map(action => action.score));
  // Pick the action once, even when it has several equally good targets.
  const finalists = ranked.filter(action => action.score >= bestScore - 1);
  return choose(finalists[randomInt(finalists.length)].options);
}

export function chooseCoupCard(options: Choice[], view: CoupBotView) {
  const proof = options.find(option => option.key.startsWith("prove:"));
  if (proof) return proof;
  const cards = options.map(option => {
    const duplicate = view.hand.filter(role => role === option.label).length > 1;
    return { option, score: cardValue(view, option.label) - (duplicate ? 4 : 0) };
  });
  const lowest = Math.min(...cards.map(card => card.score));
  return choose(cards.filter(card => card.score === lowest).map(card => card.option));
}
