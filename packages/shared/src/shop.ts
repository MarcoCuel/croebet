import { z } from "zod";

export const shopCategorySchema = z.enum(["hat"]);
export const shopCategoryLabels = { hat: "Chapéus" } as const;
const price = z.number().int().positive();
const name = z.string().trim().min(1, "Informe o nome do item.").max(100);

export const shopItemWriteSchema = z.object({
  name,
  category: shopCategorySchema,
  price,
  imageId: z.uuid(),
  active: z.boolean(),
}).strict();
export const shopItemUpdateSchema = shopItemWriteSchema.extend({ version: z.number().int().positive() });
export type ShopItemWrite = z.infer<typeof shopItemWriteSchema>;

export const shopItemSchema = shopItemWriteSchema.omit({ imageId: true }).extend({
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
  items: z.array(shopItemSchema.extend({ owned: z.boolean() })),
  equippedHatId: z.uuid().nullable(),
});
export type Shop = z.infer<typeof shopSchema>;
export const shopPurchaseSchema = z.object({ price }).strict();
export const shopEquipSchema = z.object({ itemId: z.uuid().nullable() }).strict();
