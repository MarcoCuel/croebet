import { z } from "zod";
export const mediaMaxBytes = 10 * 1024 * 1024;
export const mediaContentTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const mediaFolderIdSchema = z.uuid().transform(id => id.toLowerCase());
const mediaFolderNameSchema = z.string().trim().min(1, "Informe o nome da pasta.").max(80);
export const mediaFolderSchema = z.object({ id: mediaFolderIdSchema, parentId: mediaFolderIdSchema.nullable(), name: mediaFolderNameSchema });
export const mediaFoldersSchema = z.array(mediaFolderSchema);
export type MediaFolder = z.infer<typeof mediaFolderSchema>;
export const mediaFolderWriteSchema = mediaFolderSchema.omit({ id: true });
export const mediaFolderDeleteSchema = z.object({ ok: z.literal(true), parentId: mediaFolderIdSchema.nullable() });
export const mediaMoveSchema = z.object({ folderId: mediaFolderIdSchema.nullable(), ids: z.array(mediaFolderIdSchema).min(1).max(500) });
export const mediaMoveResultSchema = z.object({ ids: z.array(z.uuid()) });
export const mediaUsagesSchema = z.array(z.object({
  id: z.uuid(), labels: z.array(z.string()), preservedForDixit: z.boolean(), usedInDixitDeck: z.boolean(),
}));
export type MediaUsages = z.infer<typeof mediaUsagesSchema>;
export const mediaItemSchema = z.object({
  id: z.uuid(), url: z.string().startsWith("/api/v1/media/"), name: z.string().max(160),
  title: z.string().max(160).default(""), description: z.string().max(2000).default(""),
  width: z.number().int().positive(), height: z.number().int().positive(),
  bytes: z.number().int().positive(), createdAt: z.iso.datetime(), folderId: mediaFolderIdSchema.nullable().optional(),
});
export const mediaListSchema = z.object({ items: z.array(mediaItemSchema), hasMore: z.boolean() });
export const mediaQuerySchema = z.object({
  q: z.string().trim().max(160).default(""), offset: z.coerce.number().int().min(0).max(1000000).default(0),
  folder: z.union([mediaFolderIdSchema, z.literal("unfiled").transform(() => null)]).optional(),
});
export type MediaItem = z.infer<typeof mediaItemSchema>;
export const mediaDeleteResultSchema = z.object({ ok: z.literal(true) });
export const mediaDeleteBatchSize = 50;
export const mediaDeleteBatchSchema = z.object({ ids: z.array(mediaFolderIdSchema).min(1).max(mediaDeleteBatchSize) });

export const mediaUpdateSchema = z.object({ title: z.string().trim().max(160), description: z.string().trim().max(2000) });
