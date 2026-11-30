import { z } from "zod";
import { iconNameSchema, iconNodeSchema } from "./icons.js";

export const emblemImageSchema = z.string().regex(/^$|^\/api\/v1\/media\/[0-9a-f-]{36}\.webp$/, "Selecione uma imagem da biblioteca.").default("");
export const emblemColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i, "Use uma cor hexadecimal com seis dígitos.").nullable();
const title = z.string().trim().min(1, "Informe o nome.").max(80);
const description = z.string().trim().min(1, "Informe a descrição.").max(240);
const windowSchema = z.object({ start: z.iso.datetime(), end: z.iso.datetime() }).strict()
  .refine(value => Date.parse(value.end) > Date.parse(value.start), "O fim da janela deve ser posterior ao início.");
export const emblemWriteSchema = z.object({
  name: title, description, imageUrl: emblemImageSchema, icon: iconNameSchema, color: emblemColorSchema.optional(), active: z.boolean(),
  couponId: z.uuid().nullable(), futureRedemptions: z.boolean(), presenceWindow: windowSchema.nullable(),
  version: z.number().int().nonnegative(),
}).strict().refine(value => !value.futureRedemptions || value.couponId !== null, "Selecione um cupom.");
export const emblemSchema = emblemWriteSchema.safeExtend({ color: emblemColorSchema.default(null), id: z.uuid(), archivedAt: z.iso.datetime().nullable(), hasGrants: z.boolean() });
export const emblemCatalogSchema = z.object({ items: z.array(emblemSchema) });
export type Emblem = z.infer<typeof emblemSchema>;

export const earnedEmblemSchema = z.object({
  id: z.uuid(), name: title, description, imageUrl: emblemImageSchema, iconNode: iconNodeSchema,
  color: emblemColorSchema, level: z.number().int().positive().nullable(),
  earnedAt: z.iso.datetime(), isNew: z.boolean(),
}).strict();
export const publicEmblemSchema = earnedEmblemSchema.omit({ isNew: true });
export const publicEmblemGallerySchema = z.object({ items: z.array(publicEmblemSchema) }).strict();
export type PublicEmblem = z.infer<typeof publicEmblemSchema>;
export type EarnedEmblem = z.infer<typeof earnedEmblemSchema>;
export const showcaseSchema = z.object({ ids: z.array(z.uuid()).max(5).refine(ids => new Set(ids).size === ids.length, "Há emblemas repetidos.") }).strict();
export const emblemCollectionSchema = z.object({ items: z.array(earnedEmblemSchema), showcase: showcaseSchema.shape.ids }).strict();
export const emblemSourceSchema = z.enum(["manual", "coupon", "couponHistory", "presence"]);
const recipientSchema = z.object({ id: z.uuid(), username: z.string(), earnedAt: z.iso.datetime().nullable(), source: emblemSourceSchema.or(z.literal("progress")).nullable() });
export const emblemRecipientsSchema = z.object({
  items: z.array(recipientSchema), before: z.iso.datetime(), hasMore: z.boolean(), total: z.number().int().nonnegative(), pending: z.number().int().nonnegative(),
});
export const distributeEmblemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("manual"), ids: z.array(z.uuid()).min(1).max(100).refine(ids => new Set(ids).size === ids.length), reason: z.string().trim().min(1, "Informe o motivo.").max(256) }).strict(),
  z.object({ type: z.literal("couponHistory"), version: z.number().int().positive(), before: z.iso.datetime() }).strict(),
]);
export const emblemDistributionSchema = z.object({ granted: z.number().int().nonnegative() });

export type EmblemCollectionData = z.infer<typeof emblemCollectionSchema>;
export type EmblemRecipientPage = z.infer<typeof emblemRecipientsSchema>;
export type EmblemDistributionInput = z.infer<typeof distributeEmblemSchema>;

export const revokeAwardSchema = z.object({
  userId: z.uuid(),
  reason: z.string().trim().min(1, "Informe o motivo.").max(256),
}).strict();
