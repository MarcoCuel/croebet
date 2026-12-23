import { z } from "zod";
export const loveOptionsSchema = z.object({ mode:z.enum(["classic","modern"]), brutal:z.literal(false).default(false) }).strict();
export const loveActionSchema = z.discriminatedUnion("type",[
 z.object({type:z.literal("play"),card:z.number().int().min(0).max(9),target:z.number().int().min(0).max(5).optional(),guess:z.number().int().min(0).max(9).optional()}).strict(),
 z.object({type:z.literal("return"),slot:z.number().int().min(0).max(2)}).strict(),
 z.object({type:z.literal("continue")}).strict(),
 z.object({type:z.literal("next")}).strict()
]);
export const loveInspectionSchema=z.object({kind:z.enum(["priest","baron"]),actor:z.number().int().min(0).max(5),target:z.number().int().min(0).max(5),controller:z.number().int().min(0).max(5),deadline:z.number().int().nonnegative().nullable().optional(),cards:z.array(z.object({seat:z.number().int().min(0).max(5),value:z.number().int().min(0).max(9).nullable()})).min(1).max(2)}).strict();
const loveSeat = z.number().int().min(0).max(5);
export const loveHistoryEventSchema = z.discriminatedUnion("type", [
 z.object({type:z.literal("round"),round:z.number().int()}),
 z.object({type:z.literal("play"),round:z.number().int(),actor:loveSeat,card:z.number().int().min(0).max(9),target:loveSeat.optional(),guess:z.number().int().min(0).max(9).optional(),
  result:z.enum(["pending","miss","eliminated","protected","inspected","compared","tied","replaced","swapped","returned","discarded","no-target"]),eliminated:loveSeat.optional(),discarded:z.number().int().min(0).max(9).optional()}),
 z.object({type:z.literal("summary"),round:z.number().int(),winners:z.array(loveSeat),winnerCards:z.array(z.object({seat:loveSeat,value:z.number().int().min(0).max(9)})).optional(),reason:z.enum(["last-standing","highest-card","discard-tiebreak","shared"]),awards:z.array(z.object({seat:loveSeat,tokens:z.number().int(),gained:z.number().int(),spy:z.boolean()})),matchWinners:z.array(loveSeat)})
]);
export type LoveHistoryEvent = z.infer<typeof loveHistoryEventSchema>;
export const loveViewSchema=z.object({mode:z.enum(["classic","modern"]),round:z.number().int(),turn:z.number().int(),phase:z.enum(["playing","summary","over"]),deckCount:z.number().int(),removed:z.array(z.number().int()),winners:z.array(z.number().int()),log:z.array(z.string()),history:z.array(loveHistoryEventSchema).optional(),pending:z.boolean(),
 players:z.array(z.object({name:z.string(),kind:z.enum(["human","normal"]),hand:z.array(z.number().int()).nullable(),handCount:z.number().int(),discard:z.array(z.number().int()),protected:z.boolean(),out:z.boolean(),tokens:z.number().int()})),
 returnSlot:z.number().int().min(0).max(2).optional(),
 inspection:loveInspectionSchema.nullable().default(null),privateInfo:z.array(z.string()),legalActions:z.array(loveActionSchema)
});
export type LoveView=z.infer<typeof loveViewSchema>;
export type LoveAction=z.infer<typeof loveActionSchema>;

/** Fichas para vencer conforme a edição e o número de participantes da partida. */
export function loveTokenGoal(mode: LoveView["mode"], players: number): number {
 return players === 2 ? (mode === "classic" ? 7 : 6) : players === 3 ? 5 : players === 4 ? 4 : 3;
}
