import { randomInt } from "node:crypto";
import { aviadorLimits, aviadorMultiplier } from "@croebet/shared";

export const aviadorReturnPercent = 96;
const drawRange = 2 ** 47;

/**
 * P(queda >= m) = 96/m para todo m entre 1,01x e o teto. Sacar em m paga m,
 * então o retorno esperado é 96% em qualquer alvo, antes do arredondamento em Croins.
 * `draw` é uniforme em (0, 1].
 */
export function crashPoint(draw = (randomInt(drawRange) + 1) / drawRange) {
  return Math.min(aviadorLimits.maxMultiplier, Math.max(100, Math.floor(aviadorReturnPercent / draw)));
}

type Flight = { crash: number; autoTarget: number | null };
/** Desfecho automático no instante informado; null enquanto o avião segue voando. */
export function flightOutcome({ crash, autoTarget }: Flight, elapsedMs: number): { cashout: number | null } | null {
  const reached = aviadorMultiplier(elapsedMs);
  // Chegar ao teto saca sozinho, mesmo sem alvo automático.
  const target = autoTarget ?? aviadorLimits.maxMultiplier;
  if (target <= crash) return reached >= target ? { cashout: target } : null;
  return reached > crash ? { cashout: null } : null;
}
/** Multiplicador em que o voo se encerra sem ação manual. */
export function flightEnd({ crash, autoTarget }: Flight) {
  const target = autoTarget ?? aviadorLimits.maxMultiplier;
  return target <= crash ? target : crash + 1;
}
