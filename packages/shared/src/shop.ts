import { z } from "zod";

export const shopCategorySchema = z.enum(["hat"]);
export const shopCategoryLabels = { hat: "Chapéus" } as const;
const price = z.number().int().positive();
const name = z.string().trim().min(1, "Informe o nome do item.").max(100);

export const shopPromotionSchema = z.object({
  enabled: z.boolean(),
  type: z.enum(["percent", "fixed"]),
  amount: price,
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
}).strict();
export type ShopPromotion = z.infer<typeof shopPromotionSchema>;

export function promotionalPrice(base: number, promotion: Pick<ShopPromotion, "type" | "amount">) {
  const discount = promotion.type === "percent" ? BigInt(base) * BigInt(promotion.amount) / 100n : BigInt(promotion.amount);
  return Number(BigInt(base) - discount > 1n ? BigInt(base) - discount : 1n);
}

export function shopPromotionStatus(promotion: ShopPromotion | null, now: number) {
  if (!promotion?.enabled) return "disabled";
  if (promotion.endsAt && now >= Date.parse(promotion.endsAt)) return "expired";
  if (promotion.startsAt && now < Date.parse(promotion.startsAt)) return "scheduled";
  return "active";
}

export function effectiveShopPrice(base: number, promotion: ShopPromotion | null, now: number) {
  return promotion && shopPromotionStatus(promotion, now) === "active" ? promotionalPrice(base, promotion) : base;
}

const itemFields = z.object({
  name,
  category: shopCategorySchema,
  price,
  imageId: z.uuid(),
  active: z.boolean(),
  promotion: shopPromotionSchema.nullable().default(null),
}).strict();

function validatePromotion(item: { price: number; promotion: ShopPromotion | null }, ctx: z.RefinementCtx) {
  const p = item.promotion;
  if (!p) return;
  if ((p.type === "percent" && p.amount >= 100) || (p.type === "fixed" && p.amount >= item.price)
      || promotionalPrice(item.price, p) >= item.price)
    ctx.addIssue({ code: "custom", path: ["promotion", "amount"], message: "O desconto deve reduzir o preço, mantendo pelo menos 1 Croin." });
  if (p.startsAt && p.endsAt && Date.parse(p.startsAt) >= Date.parse(p.endsAt))
    ctx.addIssue({ code: "custom", path: ["promotion", "endsAt"], message: "O término deve ser posterior ao início." });
}

export const shopItemWriteSchema = itemFields.superRefine(validatePromotion);
export const shopItemUpdateSchema = itemFields.extend({ version: z.number().int().positive() }).superRefine(validatePromotion);
export type ShopItemWrite = z.infer<typeof shopItemWriteSchema>;

export const shopItemSchema = itemFields.omit({ imageId: true }).extend({
  id: z.uuid(),
  imageUrl: z.string(),
});
export const shopItemLifecycleSchema = z.object({
  action: z.enum(["archive", "restore", "delete"]),
  version: z.number().int().positive(),
}).strict();
export type ShopItemLifecycle = z.infer<typeof shopItemLifecycleSchema>;
export const adminShopItemSchema = shopItemSchema.extend({ imageId: z.uuid(), version: z.number().int().positive(), archived: z.boolean() });
export const adminShopSchema = z.object({ items: z.array(adminShopItemSchema) });
export type AdminShopItem = z.infer<typeof adminShopItemSchema>;

export const shopSchema = z.object({
  items: z.array(shopItemSchema.extend({ owned: z.boolean(), originalPrice: price })),
  equippedHatId: z.uuid().nullable(),
  serverTime: z.iso.datetime(),
});
export type Shop = z.infer<typeof shopSchema>;
export const shopPurchaseSchema = z.object({ price }).strict();
export const shopEquipSchema = z.object({ itemId: z.uuid().nullable() }).strict();
