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

export function standardDecision(state: unknown): { seat: number; key: string } | null {
  if (!state || typeof state !== "object") return null;
  if ("choices" in state) {
    const social = socialViewSchema.safeParse(state);
    return social.success && social.data.choices.length > 0
      ? { seat: social.data.turn, key: `${social.data.round}:${social.data.step}` }
      : null;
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
