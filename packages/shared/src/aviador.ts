import { z } from "zod";

// Multiplicadores trafegam em centésimos inteiros: 150 = 1,50x.
export const aviadorLimits = Object.freeze({ minStake: 1, maxStake: 1000, minTarget: 101, maxMultiplier: 10000 });
const growthPerMillisecond = 0.00012;

/** Multiplicador exibido após `elapsedMs` de voo, sem relação com o ponto sorteado. */
export function aviadorMultiplier(elapsedMs: number) {
  return Math.min(aviadorLimits.maxMultiplier, Math.floor(100 * Math.exp(Math.max(0, elapsedMs) * growthPerMillisecond)));
}
/** Primeiro milissegundo em que o voo alcança o multiplicador. */
export function aviadorTimeTo(multiplier: number) {
  let elapsed = Math.max(0, Math.floor(Math.log(multiplier / 100) / growthPerMillisecond) - 1);
  while (aviadorMultiplier(elapsed) < multiplier) elapsed++;
  return elapsed;
}
/** Croins são inteiros; a fração do prêmio fica com a casa. */
export const aviadorPayout = (stake: number, multiplier: number) => Math.floor(stake * multiplier / 100);

const multiplierSchema = z.number().int().min(100).max(aviadorLimits.maxMultiplier);
export const aviadorBetSchema = z.object({
  requestId: z.uuid(),
  stake: z.number().int().min(aviadorLimits.minStake, "A aposta mínima é 1 Croin.").max(aviadorLimits.maxStake, "A aposta máxima é 1.000 Croins."),
  autoTarget: z.number().int().min(aviadorLimits.minTarget, "O saque automático começa em 1,01x.").max(aviadorLimits.maxMultiplier, "O saque automático vai até 100x.").nullable(),
}).strict();
export type AviadorBet = z.infer<typeof aviadorBetSchema>;
const roundBase = { id: z.uuid(), stake: z.number().int().positive(), autoTarget: multiplierSchema.nullable() };
/** O ponto de queda só existe no contrato depois que o voo termina. */
export const aviadorRoundSchema = z.discriminatedUnion("status", [
  z.object({ ...roundBase, status: z.literal("flying"), elapsedMs: z.number().int().nonnegative() }).strict(),
  z.object({ ...roundBase, status: z.literal("cashed"), crash: multiplierSchema, cashout: multiplierSchema, payout: z.number().int().positive() }).strict(),
  z.object({ ...roundBase, status: z.literal("crashed"), crash: multiplierSchema }).strict(),
]);
export type AviadorRound = z.infer<typeof aviadorRoundSchema>;
export const aviadorStateSchema = z.object({ active: aviadorRoundSchema.nullable(), history: z.array(aviadorRoundSchema) }).strict();
export type AviadorState = z.infer<typeof aviadorStateSchema>;
