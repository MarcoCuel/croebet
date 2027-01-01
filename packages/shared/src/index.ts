export * from "./deployment.js";
import { publicEmblemSchema } from "./emblems.js";
import { z } from "zod";
import { adminShopItemSchema } from "./shop.js";
import { gameImageSchema } from "./games.js";
import { matchCodeSchema } from "./matches.js";
export * from "./matches.js";
export * from "./realtime.js";
export * from "./push.js";
export * from "./rich-text.js";
export * from "./pages.js";
export * from "./seo.js";
export * from "./menus.js";
export * from "./icons.js";
export * from "./slug.js";
export * from "./bonus-windows.js";

export const healthSchema = z.object({ status: z.literal("ok"), service: z.literal("croebet-api") }).strict();
export const readinessSchema = z.object({ status: z.enum(["ready", "unavailable"]) }).strict();
export const apiErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }).strict() }).strict();
export type Health = z.infer<typeof healthSchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;


export const usernameSchema = z.string().trim()
  .min(3, "Use pelo menos 3 caracteres no nome de usuário.")
  .max(24, "Use no máximo 24 caracteres no nome de usuário.")
  .regex(/^[A-Za-z0-9._]+$/, "Use letras sem acento, números, ponto ou sublinhado (_).");
const passwordSchema = z.string().refine(value => Array.from(value).length >= 8 && Array.from(value).length <= 128, "Use uma senha de 8 a 128 caracteres.");
export const registerSchema = z.object({ username: usernameSchema, password: passwordSchema }).strict();
export const usernameAvailabilitySchema = z.object({ available: z.boolean() }).strict();
export const adminUserPasswordSchema = z.object({ newPassword: passwordSchema }).strict();
export const loginSchema = z.object({ username: usernameSchema, password: z.string().min(1).max(512) }).strict();
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(512) }).strict();
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(512), newPassword: passwordSchema }).strict()
  .refine(value => value.currentPassword !== value.newPassword, "Escolha uma senha diferente da atual.");
export const accountHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
}).strict();
export const accountHistorySchema = z.object({
  items: z.array(z.object({
    gameName: z.string().nullable().default(null), gameImageUrl: gameImageSchema.default(null),
    id: z.string(), matchId: z.uuid().nullable().default(null), matchCode: matchCodeSchema.nullable().default(null), gameSlug: z.string().nullable().default(null), kind: z.enum(["transaction", "game"]), description: z.string(), createdAt: z.iso.datetime(),
    amount: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER).nullable(),
  }).strict()), hasMore: z.boolean(),
}).strict();
export type AccountHistory = z.infer<typeof accountHistorySchema>;
export const changeUsernameSchema = z.object({ username: usernameSchema }).strict();
export const profileSchema = z.object({ displayName: z.string().trim().min(1).max(40).regex(/^[^\u0000-\u001f\u007f]+$/u) }).strict();
export const avatarUrlSchema = z.string().regex(/^\/api\/v1\/avatars\/[0-9a-f-]{36}\.webp$/).nullable().default(null);
export const profileOnboardingSchema = z.object({ nameProvided: z.boolean(), remindAt: z.iso.datetime().nullable() }).strict();
export const gameTestRoles = ["admin", "developer"] as const;
export const roleSchema = z.enum(["user", ...gameTestRoles]);

export function canTestGames(role: z.infer<typeof roleSchema> | undefined) {
  return gameTestRoles.some(testRole => testRole === role);
}

export const publicUserSchema = z.object({ id: z.uuid(), username: usernameSchema, displayName: z.string(), avatarUrl: avatarUrlSchema, equippedHatUrl: z.string().optional(), usernameChangeAvailableAt: z.iso.datetime().nullable().default(null), role: roleSchema, onboarding: profileOnboardingSchema.nullable().default(null) }).strict();
export const sessionSchema = z.object({ user: publicUserSchema.nullable() }).strict();
export type PublicUser = z.infer<typeof publicUserSchema>;
export const profileActivityDaySchema = z.object({
  date: z.iso.date(), games: z.number().int().nonnegative(), wins: z.number().int().nonnegative(),
  dailyBonuses: z.number().int().nonnegative(), coupons: z.number().int().nonnegative(),
}).strict();
export const profileActivitySchema = z.object({
  timeZone: z.literal("America/Sao_Paulo"), days: z.array(profileActivityDaySchema).min(365).max(403),
}).strict();
export type ProfileActivity = z.infer<typeof profileActivitySchema>;
export type ProfileActivityDay = z.infer<typeof profileActivityDaySchema>;
export const publicProfileSchema = z.object({ username: usernameSchema, displayName: z.string(), avatarUrl: avatarUrlSchema, equippedHatUrl: z.string().optional(), activity: profileActivitySchema, emblems: z.array(publicEmblemSchema).max(5).default([]), hasEmblems: z.boolean().default(false) }).strict();
export type PublicProfile = z.infer<typeof publicProfileSchema>;
export const profilePreviewSchema = publicProfileSchema.omit({ activity: true, emblems: true, hasEmblems: true }).extend({
  joinedAt: z.iso.date(), matches: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(), achievements: z.number().int().nonnegative(),
});
export type ProfilePreview = z.infer<typeof profilePreviewSchema>;

export const croinsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const signedCroinsSchema = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const nonzeroCroinsSchema = signedCroinsSchema.refine(value => value !== 0);
export const walletSchema = z.object({ balance: signedCroinsSchema }).strict();
export const transactionSchema = z.object({
  id: z.uuid(), createdAt: z.iso.datetime(), description: z.string(),
  amount: nonzeroCroinsSchema,
  balance: signedCroinsSchema, reference: z.string().optional(),
}).strict();
export const transactionsQuerySchema = z.object({
  direction: z.enum(["all", "income", "expense"]).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
}).strict();
export const transactionsSchema = z.object({ items: z.array(transactionSchema), hasMore: z.boolean() }).strict();
// Admin-only projection: claimOrder 1 is the day's regular claim, 2+ are the extra window claims.
export const adminTransactionSchema = transactionSchema.extend({ claimOrder: z.number().int().positive().nullable() }).strict();
export const adminTransactionsSchema = z.object({ items: z.array(adminTransactionSchema), hasMore: z.boolean() }).strict();
export type AdminTransaction = z.infer<typeof adminTransactionSchema>;

// Shapes only: economic values are owned and served by Fastify.
export const economySchema = z.object({
  initialBalance: croinsSchema,
  dailyReward: croinsSchema,
  dailyResetTimeZone: z.literal("America/Sao_Paulo"),
  suggestedBets: z.array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)).min(1),
  defaultBet: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
}).strict().refine(value => value.suggestedBets.includes(value.defaultBet));
export type Economy = z.infer<typeof economySchema>;
export const dailyStatusSchema = z.object({
  balance: signedCroinsSchema,
  lastClaimAt: z.iso.datetime().nullable(),
  nextClaimAt: z.iso.datetime().nullable(),
  eligible: z.boolean(),
  serverNow: z.iso.datetime(),
}).strict();
export const couponRedeemResultSchema = dailyStatusSchema.extend({
  emblems: z.array(z.object({ id: z.uuid(), name: z.string() })).optional(),
  unlockedGame: z.literal("aviador").optional(),
});
export type DailyStatus = z.infer<typeof dailyStatusSchema>;
export const dailyClaimSchema = z.object({ requestId: z.uuid() }).strict();
export const couponAmountSchema = signedCroinsSchema.refine(value => value !== 0, "O valor do cupom deve ser diferente de zero.");

export const userStatusSchema = z.enum(["active", "suspended"]);
export const reasonSchema = z.string().trim().max(256).regex(/^[^\u0000-\u001f\u007f]*$/u).default("");
export const adminQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
  status: z.enum(["all", "active", "suspended"]).default("all"),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();
export const adminUserIdentitySchema = z.object({
  displayName: profileSchema.shape.displayName,
  username: usernameSchema,
  expectedDisplayName: z.string(),
  expectedUsername: usernameSchema,
}).strict();
export const userChangeSchema = z.object({ role: roleSchema, status: userStatusSchema, expectedRole: roleSchema, expectedStatus: userStatusSchema, reason: reasonSchema }).strict();
export const balanceAdjustmentSchema = z.object({ requestId: z.uuid(), direction: z.enum(["add", "remove"]), amount: croinsSchema.min(1), reason: reasonSchema }).strict();
export const adminUserSchema = z.object({
  id: z.uuid(), username: usernameSchema, displayName: z.string(), avatarUrl: avatarUrlSchema, equippedHatUrl: z.string().optional(),
  role: roleSchema, status: userStatusSchema, balance: signedCroinsSchema, createdAt: z.iso.datetime(), deletionScheduledAt: z.iso.datetime().nullable().default(null),
}).strict();
export type AdminUser = z.infer<typeof adminUserSchema>;
export const adminUserCountsSchema = z.object({ all: z.number().int().nonnegative(), active: z.number().int().nonnegative(), suspended: z.number().int().nonnegative() }).strict();
export const adminUsersSchema = z.object({ items: z.array(adminUserSchema), hasMore: z.boolean(), total: z.number().int().nonnegative(), counts: adminUserCountsSchema }).strict();
export const auditSchema = z.object({ id: z.uuid(), actorId: z.uuid(), actorUsername: z.string().nullable(), action: z.string(), reason: z.string(), createdAt: z.iso.datetime(), details: z.record(z.string(), z.unknown()) }).strict();
export const auditPageSchema = z.object({ items: z.array(auditSchema), hasMore: z.boolean() }).strict();
export const adminUserDetailSchema = z.object({ user: adminUserSchema, transactions: adminTransactionsSchema, audit: auditPageSchema }).strict();
export const couponCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/, "Use de 3 a 32 letras, números, hífen ou sublinhado.");
export const couponWriteSchema = z.object({
  code: couponCodeSchema, amount: couponAmountSchema, limit: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
  startsAt: z.iso.datetime().nullable(), endsAt: z.iso.datetime().nullable(), paused: z.boolean(),
  version: z.number().int().nonnegative(), reason: reasonSchema,
}).strict().refine(value => !value.startsAt || !value.endsAt || Date.parse(value.endsAt) > Date.parse(value.startsAt), { message: "O término deve ser posterior ao início.", path: ["endsAt"] });
export const couponSchema = z.object({
  id: z.uuid(), code: couponCodeSchema, amount: couponAmountSchema, limit: z.number().int().positive().nullable(),
  startsAt: z.iso.datetime().nullable(), endsAt: z.iso.datetime().nullable(), paused: z.boolean(), version: z.number().int().nonnegative(),
  redeemed: z.number().int().nonnegative(), distributed: signedCroinsSchema, linkedToEmblem: z.boolean(),
  status: z.enum(["Ativo", "Agendado", "Pausado", "Expirado", "Esgotado", "Arquivado"]),
}).strict();
export type Coupon = z.infer<typeof couponSchema>;
export const couponsQuerySchema = z.object({ q: z.string().trim().max(80).default(""), status: z.enum(["Todos", "Ativo", "Agendado", "Pausado", "Expirado", "Esgotado", "Arquivado"]).default("Todos"), offset: z.coerce.number().int().min(0).max(1000000).default(0), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict();
export const couponCountsSchema = z.object({ Todos: z.number().int().nonnegative(), Ativo: z.number().int().nonnegative(), Agendado: z.number().int().nonnegative(), Pausado: z.number().int().nonnegative(), Expirado: z.number().int().nonnegative(), Esgotado: z.number().int().nonnegative(), Arquivado: z.number().int().nonnegative() }).strict();
export const couponsSchema = z.object({ items: z.array(couponSchema), hasMore: z.boolean(), total: z.number().int().nonnegative(), counts: couponCountsSchema }).strict();
export const redemptionsSchema = z.object({
  items: z.array(z.object({
    id: z.uuid(), username: z.string().nullable(), displayName: z.string().nullable().default(null), avatarUrl: avatarUrlSchema, equippedHatUrl: z.string().optional(),
    amount: couponAmountSchema, createdAt: z.iso.datetime(),
  }).strict()),
  hasMore: z.boolean(),
}).strict();
export const couponDetailSchema = z.object({ coupon: couponSchema, redemptions: redemptionsSchema, audit: auditPageSchema }).strict();
export const adminShopDetailSchema = z.object({
  item: adminShopItemSchema,
  purchases: z.object({
    total: z.number().int().nonnegative(),
    hasMore: z.boolean(),
    items: z.array(z.object({
      operationId: z.uuid(), userId: z.uuid().nullable(), username: z.string().nullable(),
      displayName: z.string().nullable(), avatarUrl: avatarUrlSchema, equippedHatUrl: z.string().optional(),
      itemName: z.string(), price: adminShopItemSchema.shape.price, originalPrice: adminShopItemSchema.shape.price.nullable().default(null), createdAt: z.iso.datetime(),
    })),
  }),
  audit: auditPageSchema,
});
export type AdminShopDetail = z.infer<typeof adminShopDetailSchema>;
export const redeemCouponSchema = z.object({ code: couponCodeSchema, requestId: z.uuid() }).strict();
export const resourceIdSchema = z.uuid();
export const commandResultSchema = z.object({ ok: z.literal(true) }).strict();
export const resourceResultSchema = z.object({ id: z.uuid() }).strict();

export * from "./games.js";
export * from "./aviador.js";
export * from "./markets.js";
export * from "./overview.js";
export * from "./match-history.js";

export * from "./media.js";

export * from "./rankings.js";
export * from "./achievements.js";
export * from "./emblems.js";

export * from "./love-letter.js";
export * from "./solo.js";
export * from "./cacheta.js";
export * from "./sextou.js";
export * from "./spyfall.js";
export * from "./sala-social.js";
export * from "./dixit.js";
export * from "./adedonha.js";

export * from "./game-registry.js";

export * from "./chat.js";

export * from "./table-visual-settings.js";

export * from "./codenames.js";

export * from "./shop.js";

export * from "./skull.js";
