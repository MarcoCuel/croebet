import { z } from "zod";

export const stationSignalSchema = z.enum(["wave", "pulse", "echo", "beam", "spark", "orbit"]);
export const signalNames: Record<z.infer<typeof stationSignalSchema>, string> = {
  wave: "Onda",
  pulse: "Pulso",
  echo: "Eco",
  beam: "Feixe",
  spark: "Faísca",
  orbit: "Órbita",
};

export const signalSeatSchema = z.number().int().min(0).max(11);
export const transmissionSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const signalPairSchema = z.tuple([stationSignalSchema, stationSignalSchema]);
export const signalProtocolSchema = z.tuple([signalPairSchema, signalPairSchema, signalPairSchema]);
export const signalFactionSchema = z.enum(["crew", "infiltrators"]);
export const signalPlayerSchema = z.object({ name: z.string(), kind: z.enum(["human", "normal"]) }).strict();

export const spyfallOptionsSchema = z.object({
  mode: z.enum(["standard", "extended"]),
  phaseSeconds: z.enum(["30", "60", "90"]).default("60"),
}).strict();
export const spyfallActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("signal-send"), seat: signalSeatSchema, transmission: transmissionSchema, signal: stationSignalSchema }).strict(),
  z.object({ type: z.literal("signal-vote"), seat: signalSeatSchema, target: signalSeatSchema.nullable() }).strict(),
]);

export const signalReportSchema = z.object({
  transmission: transmissionSchema,
  signals: z.array(stationSignalSchema.nullable()).min(3).max(12),
  delivered: z.boolean(),
}).strict();
export const signalVerdictSchema = z.object({
  detained: z.array(signalSeatSchema).max(2),
  votes: z.array(z.number().int().min(0).max(11)).min(3).max(12),
  crew: z.number().int().min(0).max(5),
  infiltrators: z.number().int().min(0).max(5),
  winningFaction: signalFactionSchema,
  winners: z.array(signalSeatSchema).min(1).max(11),
}).strict();

export const spyfallViewSchema = z.object({
  game: z.literal("spyfall"),
  mode: spyfallOptionsSchema.shape.mode,
  phase: z.enum(["playing", "over"]),
  stage: z.enum(["signal", "ballot", "result"]),
  round: transmissionSchema,
  turn: signalSeatSchema.nullable(),
  deadline: z.number().int().positive().nullable(),
  players: z.array(signalPlayerSchema).min(3).max(12),
  submissions: z.array(signalSeatSchema).max(12),
  reports: z.array(signalReportSchema).max(3),
  verdict: signalVerdictSchema.nullable(),
  log: z.array(z.string()).max(4),
  briefing: z.object({ faction: signalFactionSchema, protocol: signalProtocolSchema.nullable() }).strict().nullable(),
  legalActions: z.array(spyfallActionSchema).max(12),
}).strict();

export type SpyfallOptions = z.infer<typeof spyfallOptionsSchema>;
export type SpyfallAction = z.infer<typeof spyfallActionSchema>;
export type SpyfallView = z.infer<typeof spyfallViewSchema>;

export function spyfallInfiltrators(mode: SpyfallOptions["mode"], players: number) {
  return mode === "extended" && players >= 6 ? 2 : 1;
}

export function spyfallScore(verdict: SpyfallView["verdict"], seat: number) {
  if (!verdict) return 0;
  const faction = verdict.winners.includes(seat) ? verdict.winningFaction :
    verdict.winningFaction === "crew" ? "infiltrators" : "crew";
  return verdict[faction];
}
