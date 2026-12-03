import { socialViewSchema } from "@croebet/shared";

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
  if ("choices" in state) {
    const social = socialViewSchema.safeParse(state);
    if (!social.success || !social.data.choices.length) return null;
    const { game, turn, choices, round, step } = social.data;
    if (social.data.investigation) {
      if (social.data.phase === "discuss") return null;
      const vote = choices.find(choice => choice.key.startsWith("vote:"));
      return vote && viewerSeat !== undefined
        ? { seat: viewerSeat, key: vote.key.split(":").slice(0, 3).join(":") }
        : { seat: turn, key: `${round}:${social.data.phase}:${step}` };
    }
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
