import { cachetaViewSchema, sextouViewSchema, socialViewSchema } from "@croebet/shared";
import { hexislandViewSchema } from "@croebet/shared/hexisland";

/** Shared decision rule for games with private, server-confirmed actions. */
type DecisionView = {
  phase?: unknown;
  stage?: unknown;
  round?: unknown;
  turn?: unknown;
  log?: unknown;
  legalActions?: unknown;
  inspection?: { controller?: unknown } | null;
};

export function standardDecision(state: unknown, viewerSeat?: number): { seat: number; key: string } | null {
  if (!state || typeof state !== "object") return null;
  if ("game" in state && state.game === "cacheta") {
    const parsed=cachetaViewSchema.safeParse(state);
    if(!parsed.success || parsed.data.phase!=="draw" || !parsed.data.hand.length)return null;
    return {seat:parsed.data.turn,key:String(parsed.data.step)};
  }
  if ("game" in state && state.game === "sextou") {
    const parsed = sextouViewSchema.safeParse(state);
    if (!parsed.success || viewerSeat === undefined) return null;
    const { phase, round, turn, players, plays, active } = parsed.data;
    const waiting = phase === "choose" ? players[viewerSeat]?.kind === "human" && !players[viewerSeat].done
      : phase === "pay" && active !== null && plays[active]?.seat === viewerSeat;
    return waiting ? { seat: viewerSeat, key: `${phase}:${round}:${turn}` } : null;
  }
  if ("game" in state && state.game === "hexisland") {
    const parsed = hexislandViewSchema.safeParse(state);
    return parsed.success ? parsed.data.decision : null;
  }
  if ("choices" in state) {
    const social = socialViewSchema.safeParse(state);
    if (!social.success || !social.data.choices.length) return null;
    const { game, turn, choices, round, step } = social.data;
    // A timed Coup reaction belongs to every eligible viewer, not just state.turn.
    const reaction = game === "coup" ? choices[0].key.split("@")[1] : undefined;
    if (reaction && viewerSeat !== undefined) return { seat: viewerSeat, key: reaction };
    return { seat: turn, key: `${round}:${step}` };
  }
  const view = state as DecisionView;
  if (view.phase !== "playing" || !Array.isArray(view.legalActions) || view.legalActions.length === 0) return null;
  const inspection = view.inspection && typeof view.inspection === "object" ? view.inspection : null;
  const seat = typeof inspection?.controller === "number" ? inspection.controller : view.turn;
  if (typeof seat !== "number" || !Number.isInteger(seat) || typeof view.round !== "number") return null;
  const log = Array.isArray(view.log) ? view.log.length : 0;
  const stage = typeof view.stage === "string" ? `${view.stage}:` : "";
  return { seat, key: `${stage}${view.round}:${seat}:${log}:${view.legalActions.length}` };
}

export function standardLogLength(state: unknown): number {
  if (!state || typeof state !== "object") return 0;
  const log = (state as { log?: unknown }).log;
  return Array.isArray(log) ? log.length : 0;
}
