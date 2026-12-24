import { shopEquipSchema, shopItemLifecycleSchema, shopItemUpdateSchema, shopItemWriteSchema, shopPurchaseSchema } from "@croebet/shared";
import { changeShopItemLifecycle, equipShopHat, purchaseShopItem, readAdminShop, readAdminShopItem, readShop, saveShopItem } from "../shop/service.ts";
import { wordAdminInputSchema, wordBankQuerySchema } from "@croebet/shared";
import { manageWordBank, readWordBank, readWordVotes } from "../games/codenames/word-bank.ts";
import { dixitDeckWriteSchema } from "@croebet/shared";
import { readDixitDeck, saveDixitDeck } from "../games/dixit-deck.ts";
import { spyfallLocationImportMaxBytes, spyfallLocationImportSchema, spyfallLocationWriteSchema } from "@croebet/shared";
import { importSpyfallLocations, readSpyfallLocations, saveSpyfallLocation } from "../games/spyfall/catalog.ts";
import { readEmblem, readEmblemCatalog, readEmblemCollection, readEmblemRecipients, readAchievementRecipients, saveEmblem, changeEmblemStatus, distributeEmblem, saveEmblemShowcase, markEmblemsSeen } from "../achievements/emblems.ts";
import { tableVisualPresetSchema } from "@croebet/shared";
import { readTableVisualSettings, saveTableVisualSettings } from "./table-visual-settings.ts";
import { achievementWriteSchema, emblemWriteSchema, distributeEmblemSchema, showcaseSchema } from "@croebet/shared";
import { readAchievementDefinitions, readAchievementDefinition, saveAchievement, changeAchievementStatus, readOwnAchievements } from "../achievements/service.ts";
import { mediaQuerySchema, mediaMaxBytes, mediaContentTypes, mediaUpdateSchema, mediaFolderIdSchema, mediaFolderWriteSchema, mediaMoveSchema, mediaDeleteBatchSchema } from "@croebet/shared";
import type { ImageStorage } from "../storage/images.ts";
import { validImageKey } from "../storage/images.ts";
import { readMedia, uploadMedia, deleteMedia, deleteMediaBatch, updateMedia, readMediaUsages } from "../media/service.ts";
import { readMediaFolders, saveMediaFolder, deleteMediaFolder, moveMedia } from "../media/folders.ts";
import { adminUserPasswordSchema, adminUserIdentitySchema } from "@croebet/shared";
import { scheduleUserDeletion, changeUserPassword, changeUserIdentity } from "./service.ts";
import { matchHistoryQuerySchema, matchValiditySchema } from "@croebet/shared";
import { cancelAdminMatch, readGameHistory, readMatchReplay, setMatchValidity } from "./match-history.ts";
import { catalogMarketWriteSchema, catalogMarketDeleteSchema } from "@croebet/shared";
import { readMarkets, readMarket, saveMarket, deleteMarket } from "../markets/service.ts";
import { gameDeleteSchema, gameCreateSchema, gameSlugSchema, gameWriteSchema, playtestInterestSchema } from "@croebet/shared";
import { deleteGame, createGame, readGame, readGames, restoreGame, saveGame, gamePlaytestInterest, GameCreateConflict } from "../games/service.ts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { adminQuerySchema, userChangeSchema, balanceAdjustmentSchema, couponWriteSchema, couponsQuerySchema,
  redeemCouponSchema, adminUserDetailSchema, couponDetailSchema, bonusWindowSettingsSchema } from "@croebet/shared";
import { readBonusWindowSettings } from "../economy/settings.ts";
import { saveBonusWindowSettings } from "./bonus-windows.ts";
import { tokenHash } from "../auth/security.ts";
import { WalletError } from "../wallet/service.ts";
import { ManagementError, readAdminUser, readAdminUsers, readAdminTransactions, readAudit, changeUser, adjustBalance, readCoupon, readCoupons, readRedemptions, saveCoupon, removeCoupon } from "./service.ts";
import { redeemCoupon } from "./redeem.ts";
import { aviadorBetSchema } from "@croebet/shared";
import { cashOutAviador, placeAviadorBet, readAviador, waitAviadorRound } from "../aviador/service.ts";
import { pageSlugSchema, pageWriteSchema, pageDeleteSchema } from "@croebet/shared";
import { readPageLinks, readPage, readPages, savePage, deletePage, readPageAuthors } from "../pages/service.ts";
import { menuLocationSchema, menuWriteSchema } from "@croebet/shared";
import { readNavigation, readMenus, saveMenu } from "../menus/service.ts";
import { overviewQuerySchema } from "@croebet/shared";
import { readSeo, saveSeo } from "./seo.ts";
import { seoSettingsSchema } from "@croebet/shared";
import { readOverview } from "./overview.ts";

type Options = { mediaStorage?: ImageStorage; pool: Pool; sessionName: string; current: (token: string | undefined) => Promise<{ id: string; role: string } | null>; limit: (key: string, maximum: number) => Promise<boolean> };
const mediaUploadsPerHour = 240;

export async function managementRoutes(app: FastifyInstance, options: Options) {
  const { pool, current, sessionName, limit } = options;
  async function run(request: FastifyRequest, reply: FastifyReply, admin: boolean, action: (actor: { id: string; role: string }, hash: string) => Promise<unknown>, { rateLimitChecked = false } = {}) {
    const actor = await current(request.cookies[sessionName]);
    if (!actor || (admin && actor.role !== "admin")) return reply.code(admin ? 404 : 401).send({ error: { code: admin ? "NOT_FOUND" : "UNAUTHENTICATED", message: admin ? "Recurso não encontrado." : "Entre novamente." } });
    if (request.method !== "GET" && !rateLimitChecked && !await limit(`management:${actor.id}`, 120)) return reply.code(429).send({ error: { code: "RATE_LIMIT", message: "Muitas tentativas. Tente novamente mais tarde." } });
    try { return await action(actor, tokenHash(request.cookies[sessionName]!)); }
    catch (error) {
      if (error instanceof GameCreateConflict) return reply.code(error.status).send({ error: { code: error.code, message: error.message, details: error.game } });
      if (error instanceof ManagementError) return reply.code(error.status).send({ error: { code: error.code, message: error.message } });
      if (error instanceof z.ZodError) return reply.code(400).send({ error: { code: "INVALID_INPUT", message: error.issues[0].message } });
      if (error instanceof WalletError) return reply.code(409).send({ error: { code: error.code, message: error.code === "INSUFFICIENT_FUNDS" ? "Saldo insuficiente para a retirada." : "Não foi possível movimentar a carteira. Confira os valores." } });
      if (error && typeof error === "object" && "code" in error && error.code === "23505") return reply.code(409).send({ error: { code: "CONFLICT", message: "Este código ou endereço já existe, ou este pedido já foi processado." } });
      throw error;
    }
  }
  app.get("/api/v1/shop", async request => readShop(pool, (await current(request.cookies[sessionName]))?.id ?? null));
  app.post("/api/v1/shop/items/:id/purchase", (request, reply) => run(request, reply, false, (actor, hash) =>
    purchaseShopItem(pool, actor.id, hash, id(request), shopPurchaseSchema.parse(request.body).price)));
  app.put("/api/v1/shop/equipped-hat", (request, reply) => run(request, reply, false, (actor, hash) =>
    equipShopHat(pool, actor.id, hash, shopEquipSchema.parse(request.body).itemId)));
  app.get("/api/v1/admin/shop", (request, reply) => run(request, reply, true, () => readAdminShop(pool)));
  app.get("/api/v1/admin/shop/:id", (request, reply) => run(request, reply, true, () =>
    readAdminShopItem(pool, id(request), adminQuerySchema.parse(request.query))));
  app.post("/api/v1/admin/shop/:id/lifecycle", (request, reply) => run(request, reply, true, (actor, hash) =>
    changeShopItemLifecycle(pool, actor.id, hash, id(request), shopItemLifecycleSchema.parse(request.body))));
  app.post("/api/v1/admin/shop", (request, reply) => run(request, reply, true, (actor, hash) =>
    saveShopItem(pool, actor.id, hash, shopItemWriteSchema.parse(request.body))));
  app.patch("/api/v1/admin/shop/:id", (request, reply) => run(request, reply, true, (actor, hash) => {
    const { version, ...input } = shopItemUpdateSchema.parse(request.body);
    return saveShopItem(pool, actor.id, hash, input, { id: id(request), version });
  }));
  app.get("/api/v1/admin/codenames/words", (request, reply) => run(request, reply, true, actor =>
    readWordBank(pool, actor.id, wordBankQuerySchema.parse(request.query), true)));
  app.put("/api/v1/admin/codenames/words", (request, reply) => run(request, reply, true, (actor, hash) =>
    manageWordBank(pool, actor.id, hash, wordAdminInputSchema.parse(request.body))));
  app.get("/api/v1/admin/codenames/suggestions/:id/votes", (request, reply) => run(request, reply, true, () =>
    readWordVotes(pool, id(request))));
  if (options.mediaStorage) {
    const storage = options.mediaStorage;
    app.get("/api/v1/admin/media", (request, reply) => run(request, reply, true, async () => {
      const query = mediaQuerySchema.parse(request.query);
      return readMedia(pool, query.q, query.offset, query.folder);
    }));
    app.get("/api/v1/admin/media/folders", (request, reply) => run(request, reply, true, () => readMediaFolders(pool)));
    app.post("/api/v1/admin/media/folders", (request, reply) => run(request, reply, true, (actor, hash) => saveMediaFolder(pool, actor.id, hash, null, mediaFolderWriteSchema.parse(request.body))));
    app.patch("/api/v1/admin/media/folders/:id", (request, reply) => run(request, reply, true, (actor, hash) => saveMediaFolder(pool, actor.id, hash, id(request), mediaFolderWriteSchema.parse(request.body))));
    app.delete("/api/v1/admin/media/folders/:id", (request, reply) => run(request, reply, true, (actor, hash) => deleteMediaFolder(pool, actor.id, hash, id(request))));
    app.patch("/api/v1/admin/media/location", (request, reply) => run(request, reply, true, (actor, hash) => {
      const input = mediaMoveSchema.parse(request.body);
      return moveMedia(pool, actor.id, hash, input.ids, input.folderId);
    }));
    app.get("/api/v1/admin/media/usages", (request, reply) => run(request, reply, true, () => {
      const ids = z.string().max(3700).transform(value => value.split(",")).pipe(z.array(mediaFolderIdSchema).min(1).max(100)).parse((request.query as { ids?: unknown }).ids);
      return readMediaUsages(pool, ids);
    }));
    app.post("/api/v1/admin/media", {
      bodyLimit: mediaMaxBytes,
      onRequest: async (request, reply) => {
        const actor = await current(request.cookies[sessionName]);
        if (!actor || actor.role !== "admin") return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Recurso não encontrado." } });
        if (!await limit(`media-upload:${actor.id}`, mediaUploadsPerHour)) return reply.code(429).send({ error: { code: "RATE_LIMIT", message: "Muitos envios. Tente novamente na próxima hora." } });
      },
    }, (request, reply) => run(request, reply, true, async (actor, hash) => {
      const type = request.headers["content-type"]?.split(";")[0] ?? "";
      if (!(mediaContentTypes as readonly string[]).includes(type) || !Buffer.isBuffer(request.body)) throw new ManagementError(400, "INVALID_IMAGE", "Escolha um JPG, PNG ou WebP.");
      const { name, folderId } = z.object({ name: z.string().max(1000).default("Imagem"), folderId: mediaFolderIdSchema.optional() }).parse(request.query);
      return uploadMedia(pool, storage, actor.id, hash, request.body, type, name, folderId);
    }, { rateLimitChecked: true }));
    app.patch("/api/v1/admin/media/:id", (request, reply) => run(request, reply, true, async (actor, hash) => updateMedia(pool, actor.id, hash, id(request), mediaUpdateSchema.parse(request.body))));
    app.delete("/api/v1/admin/media/:id", (request, reply) => run(request, reply, true, async (actor, hash) => deleteMedia(pool, actor.id, hash, id(request))));
    app.post("/api/v1/admin/media/bulk-delete", (request, reply) => run(request, reply, true, (actor, hash) => {
      const { ids } = mediaDeleteBatchSchema.parse(request.body);
      return deleteMediaBatch(pool, actor.id, hash, ids);
    }));
    app.get<{Params: {key: string}}>("/api/v1/media/:key", async (request, reply) => {
      const { key } = request.params;
      if (!validImageKey(key)) return reply.code(404).send();
      const { rows: [art] } = await pool.query<{ id: string }>(`
        select media.id from media_assets media
        where media.id=coalesce((select media_id from dixit_artwork_replacements where previous_id=$1), $1)
          and media.state in ('ready','archived')`, [key.slice(0,-5)]);
      if (!art) return reply.code(404).send();
      const resolvedKey = `${art.id}.webp`;
      const etag = `"${resolvedKey}"`;
      reply.header("Cache-Control", "public, no-cache").header("ETag", etag).header("X-Content-Type-Options", "nosniff");
      if (request.headers["if-none-match"] === etag) return reply.code(304).send();
      try { return reply.type("image/webp").send(await storage.get(resolvedKey)); }
      catch { return reply.code(503).header("Cache-Control", "no-store").send(); }
    });
  }
  app.get("/api/v1/admin/table-visual-settings", (request, reply) => run(request, reply, true, async () => {
    reply.header("Cache-Control", "no-store");
    return readTableVisualSettings(pool);
  }));
  app.patch("/api/v1/admin/table-visual-settings", (request, reply) => run(request, reply, true, async (actor, hash) =>
    saveTableVisualSettings(pool, actor.id, hash, tableVisualPresetSchema.parse(request.body))));
  app.get("/api/v1/seo", async () => { const settings = await readSeo(pool); return { ...settings, index: process.env.APP_ENV === "production" && settings.index }; });
  app.get("/api/v1/seo/paths", async () => {
    const settings = await readSeo(pool);
    if (process.env.APP_ENV !== "production" || !settings.index) return { paths: [] };
    const [pages, games] = await Promise.all([readPages(pool), readGames(pool)]);
    return { paths: [...(settings.home.index ? ["/"] : []), ...(settings.games.index ? ["/jogos"] : []), ...(settings.index ? ["/rankings"] : []), ...pages.items.filter(p => p.published && p.seo.index).map(p => `/${p.slug}`), ...games.items.filter(g => g.seo.index).map(g => `/jogos/${g.slug}`)] };
  });
  app.get("/api/v1/admin/seo", (request, reply) => run(request, reply, true, async () => readSeo(pool)));
  app.patch("/api/v1/admin/seo", (request, reply) => run(request, reply, true, async (actor, hash) => saveSeo(pool, actor.id, hash, seoSettingsSchema.parse(request.body))));
  app.get("/api/v1/admin/bonus-windows", (request, reply) => run(request, reply, true, async () => readBonusWindowSettings(pool)));
  app.patch("/api/v1/admin/bonus-windows", (request, reply) => run(request, reply, true, async (actor, hash) =>
    saveBonusWindowSettings(pool, actor.id, hash, bonusWindowSettingsSchema.parse(request.body))));
  app.get("/api/v1/admin/overview", (request, reply) => run(request, reply, true, async () => readOverview(pool, overviewQuerySchema.parse(request.query).days)));
  app.get<{ Querystring: { sort?: string } }>("/api/v1/games", async request => readGames(pool, false, request.query.sort === "most-played"));
  app.get("/api/v1/games/:slug", async (request, reply) => {
    const parsed = gameSlugSchema.safeParse((request.params as { slug: string }).slug);
    if (!parsed.success) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Jogo não encontrado." } });
    try { return await readGame(pool, parsed.data); }
    catch (error) { if (error instanceof ManagementError) return reply.code(error.status).send({ error: { code: error.code, message: error.message } }); throw error; }
  });
  const id = (request: FastifyRequest) => z.uuid().parse((request.params as { id: string }).id);
  app.get("/api/v1/games/:id/playtest", (request, reply) => run(request, reply, false, actor =>
    gamePlaytestInterest(pool, id(request), actor.id)));
  app.patch("/api/v1/games/:id/playtest", (request, reply) => run(request, reply, false, actor =>
    gamePlaytestInterest(pool, id(request), actor.id, playtestInterestSchema.parse(request.body).interested)));
  const catalogActionSchema = z.object({ version: z.number().int().nonnegative() }).strict();
  for (const [resource, changeStatus] of [["achievements", changeAchievementStatus], ["emblems", changeEmblemStatus]] as const) {
    app.delete(`/api/v1/admin/${resource}/:id`, (request, reply) => run(request, reply, true, (actor, hash) =>
      changeStatus(pool, actor.id, hash, id(request), catalogActionSchema.parse(request.body).version, "delete")));
    for (const action of ["archive", "restore"] as const) {
      app.post(`/api/v1/admin/${resource}/:id/${action}`, (request, reply) => run(request, reply, true, (actor, hash) =>
        changeStatus(pool, actor.id, hash, id(request), catalogActionSchema.parse(request.body).version, action)));
    }
  }
  app.get("/api/v1/me/achievements", (request, reply) => run(request, reply, false, async (actor, hash) => readOwnAchievements(pool, actor.id, hash)));
  app.get("/api/v1/admin/achievements", (request, reply) => run(request, reply, true, async () => readAchievementDefinitions(pool)));
  app.get("/api/v1/admin/achievements/:id", (request, reply) => run(request, reply, true, async () => readAchievementDefinition(pool, id(request))));
  app.get("/api/v1/admin/achievements/:id/recipients", (request, reply) => run(request, reply, true, () => {
    const { offset } = z.object({ offset: z.coerce.number().int().min(0).max(1000000).default(0) }).strict().parse(request.query);
    return readAchievementRecipients(pool, id(request), offset);
  }));
  app.post("/api/v1/admin/achievements", { bodyLimit: 1048576 }, (request, reply) => run(request, reply, true, async (actor, hash) => saveAchievement(pool, actor.id, hash, null, achievementWriteSchema.parse(request.body))));
  app.patch("/api/v1/admin/achievements/:id", { bodyLimit: 1048576 }, (request, reply) => run(request, reply, true, async (actor, hash) => saveAchievement(pool, actor.id, hash, id(request), achievementWriteSchema.parse(request.body))));
  app.get("/api/v1/me/emblems", (request, reply) => run(request, reply, false, async (actor, hash) => {
    await readOwnAchievements(pool, actor.id, hash);
    return readEmblemCollection(pool, actor.id);
  }));
  app.patch("/api/v1/me/emblems/showcase", (request, reply) => run(request, reply, false, actor =>
    saveEmblemShowcase(pool, actor.id, showcaseSchema.parse(request.body).ids)));
  app.patch("/api/v1/me/emblems/seen", (request, reply) => run(request, reply, false, actor =>
    markEmblemsSeen(pool, actor.id, z.object({ through: z.iso.datetime() }).strict().parse(request.body).through)));
  app.get("/api/v1/admin/emblems", (request, reply) => run(request, reply, true, () => readEmblemCatalog(pool)));
  app.get("/api/v1/admin/emblems/:id", (request, reply) => run(request, reply, true, () => readEmblem(pool, id(request))));
  app.post("/api/v1/admin/emblems", (request, reply) => run(request, reply, true, (actor, hash) =>
    saveEmblem(pool, actor.id, hash, null, emblemWriteSchema.parse(request.body))));
  app.patch("/api/v1/admin/emblems/:id", (request, reply) => run(request, reply, true, (actor, hash) =>
    saveEmblem(pool, actor.id, hash, id(request), emblemWriteSchema.parse(request.body))));
  app.get("/api/v1/admin/emblems/:id/recipients", (request, reply) => run(request, reply, true, () => {
    const { offset, mode, before } = z.object({ offset: z.coerce.number().int().min(0).max(1000000).default(0),
      mode: z.enum(["history", "coupon"]).default("history"), before: z.iso.datetime().optional() }).strict().parse(request.query);
    return readEmblemRecipients(pool, id(request), offset, mode === "coupon", before ?? null);
  }));
  app.post("/api/v1/admin/emblems/:id/distribute", (request, reply) => run(request, reply, true, (actor, hash) =>
    distributeEmblem(pool, actor.id, hash, id(request), distributeEmblemSchema.parse(request.body))));
  app.get("/api/v1/admin/games", (request, reply) => run(request, reply, true, async () => readGames(pool, true)));
  app.get("/api/v1/admin/games/:id", (request, reply) => run(request, reply, true, async () => readGame(pool, id(request), true)));
  app.get("/api/v1/admin/games/:id/dixit-deck", (request, reply) => run(request, reply, true, () => readDixitDeck(pool, id(request))));
  app.put("/api/v1/admin/games/:id/dixit-deck", (request, reply) => run(request, reply, true, (actor, hash) =>
    saveDixitDeck(pool, actor.id, hash, id(request), dixitDeckWriteSchema.parse(request.body))));
  app.get("/api/v1/admin/games/:id/spyfall-locations", (request, reply) => run(request, reply, true, () =>
    readSpyfallLocations(pool, id(request))));
  app.put("/api/v1/admin/games/:id/spyfall-locations", (request, reply) => run(request, reply, true, (actor, hash) =>
    saveSpyfallLocation(pool, actor.id, hash, id(request), spyfallLocationWriteSchema.parse(request.body))));
  app.post("/api/v1/admin/games/:id/spyfall-locations/import", { bodyLimit: spyfallLocationImportMaxBytes }, (request, reply) =>
    run(request, reply, true, (actor, hash) => importSpyfallLocations(pool, actor.id, hash, id(request), spyfallLocationImportSchema.parse(request.body))));
  app.get("/api/v1/admin/games/:id/matches", (request, reply) => run(request, reply, true, async () => readGameHistory(pool, id(request), matchHistoryQuerySchema.parse(request.query))));
  app.get("/api/v1/admin/games/:id/matches/:matchId", (request, reply) => run(request, reply, true, async () => {
    const query = matchHistoryQuerySchema.parse(request.query);
    return readMatchReplay(pool, id(request), z.uuid().parse((request.params as {matchId:string}).matchId), query.offset, query.limit);
  }));
  app.patch("/api/v1/admin/games/:id/matches/:matchId/validity", (request, reply) => run(request, reply, true, async (actor, hash) => {
    const matchId = z.uuid().parse((request.params as { matchId: string }).matchId);
    const { validForStats } = matchValiditySchema.parse(request.body);
    return setMatchValidity(pool, actor.id, hash, id(request), matchId, validForStats);
  }));
  app.post("/api/v1/admin/games/:id/matches/:matchId/cancel", (request, reply) => run(request, reply, true, (actor, hash) =>
    cancelAdminMatch(pool, actor.id, hash, id(request), z.uuid().parse((request.params as { matchId: string }).matchId))));
  app.post("/api/v1/admin/games", (request, reply) => run(request, reply, true, async (actor, hash) => createGame(pool, actor.id, hash, gameCreateSchema.parse(request.body))));
  app.post("/api/v1/admin/games/:id/restore", (request, reply) => run(request, reply, true, (actor, hash) => restoreGame(pool, actor.id, hash, id(request), gameDeleteSchema.parse(request.body))));
  app.delete("/api/v1/admin/games/:id", (request, reply) => run(request, reply, true, async (actor, hash) => deleteGame(pool, actor.id, hash, id(request), gameDeleteSchema.parse(request.body))));
  app.patch("/api/v1/admin/games/:id", (request, reply) => run(request, reply, true, async (actor, hash) => saveGame(pool, actor.id, hash, id(request), gameWriteSchema.parse(request.body))));
  app.get("/api/v1/admin/markets", (request, reply) => run(request, reply, true, async () => readMarkets(pool)));
  app.get("/api/v1/admin/markets/:id", (request, reply) => run(request, reply, true, async () => readMarket(pool, id(request))));
  app.post("/api/v1/admin/markets", (request, reply) => run(request, reply, true, async (actor, hash) => saveMarket(pool, actor.id, hash, null, catalogMarketWriteSchema.parse(request.body))));
  app.patch("/api/v1/admin/markets/:id", (request, reply) => run(request, reply, true, async (actor, hash) => saveMarket(pool, actor.id, hash, id(request), catalogMarketWriteSchema.parse(request.body))));
  app.delete("/api/v1/admin/markets/:id", (request, reply) => run(request, reply, true, async (actor, hash) => deleteMarket(pool, actor.id, hash, id(request), catalogMarketDeleteSchema.parse(request.body).version)));
  app.get("/api/v1/navigation", async () => readNavigation(pool));
  app.get("/api/v1/admin/menus", (request, reply) => run(request, reply, true, async () => readMenus(pool)));
  app.patch("/api/v1/admin/menus/:location", (request, reply) => run(request, reply, true, async (actor, hash) => saveMenu(pool, actor.id, hash,
    menuLocationSchema.parse((request.params as { location: string }).location), menuWriteSchema.parse(request.body))));
  app.get("/api/v1/pages", async () => readPageLinks(pool));
  app.get("/api/v1/pages/:slug", async (request, reply) => {
    const parsed = pageSlugSchema.safeParse((request.params as { slug: string }).slug);
    if (!parsed.success) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Página não encontrada." } });
    try { return await readPage(pool, parsed.data); }
    catch (error) { if (error instanceof ManagementError) return reply.code(error.status).send({ error: { code: error.code, message: error.message } }); throw error; }
  });
  app.get("/api/v1/admin/page-authors", (request, reply) => run(request, reply, true, async () => readPageAuthors(pool)));
  app.delete("/api/v1/admin/pages/:id", (request, reply) => run(request, reply, true, async (actor, hash) => deletePage(pool, actor.id, hash, id(request), pageDeleteSchema.parse(request.body).version)));
  app.get("/api/v1/admin/pages", (request, reply) => run(request, reply, true, async () => readPages(pool)));
  app.get("/api/v1/admin/pages/:id", (request, reply) => run(request, reply, true, async () => readPage(pool, id(request), true)));
  app.post("/api/v1/admin/pages", (request, reply) => run(request, reply, true, async (actor, hash) => savePage(pool, actor.id, hash, null, pageWriteSchema.parse(request.body))));
  app.patch("/api/v1/admin/pages/:id", (request, reply) => run(request, reply, true, async (actor, hash) => savePage(pool, actor.id, hash, id(request), pageWriteSchema.parse(request.body))));
  app.get("/api/v1/admin/users", (request, reply) => run(request, reply, true, async () => readAdminUsers(pool, adminQuerySchema.parse(request.query))));
  app.get("/api/v1/admin/users/:id", (request, reply) => run(request, reply, true, async () => {
    const userId = id(request);
    const [user, transactions, audit] = await Promise.all([readAdminUser(pool, userId), readAdminTransactions(pool, userId, 20, 0), readAudit(pool, userId)]);
    return adminUserDetailSchema.parse({ user, transactions, audit });
  }));
  app.get("/api/v1/admin/users/:id/transactions", (request, reply) => run(request, reply, true, async () => {
    const query = adminQuerySchema.parse(request.query); return readAdminTransactions(pool, id(request), query.limit, query.offset);
  }));
  app.get("/api/v1/admin/audit/:id", (request, reply) => run(request, reply, true, async () => {
    const query = adminQuerySchema.parse(request.query); return readAudit(pool, id(request), query.offset, query.limit);
  }));
  app.delete("/api/v1/admin/users/:id", (request, reply) => run(request, reply, true, async (actor, hash) => {
    await scheduleUserDeletion(pool, actor.id, hash, id(request)); return { ok: true };
  }));
  app.patch("/api/v1/admin/users/:id/password", (request, reply) => run(request, reply, true, async (actor, hash) => {
    if (!await limit(`admin-password:${actor.id}`, 10)) throw new ManagementError(429, "RATE_LIMIT", "Muitas tentativas. Tente novamente mais tarde.");
    await changeUserPassword(pool, actor.id, hash, id(request), adminUserPasswordSchema.parse(request.body));
    return { ok: true };
  }));
  app.patch("/api/v1/admin/users/:id/identity", (request, reply) => run(request, reply, true, async (actor, hash) => {
    await changeUserIdentity(pool, actor.id, hash, id(request), adminUserIdentitySchema.parse(request.body)); return { ok: true };
  }));
  app.patch("/api/v1/admin/users/:id", (request, reply) => run(request, reply, true, async (actor, hash) => {
    await changeUser(pool, actor.id, hash, id(request), userChangeSchema.parse(request.body)); return { ok: true };
  }));
  app.post("/api/v1/admin/users/:id/adjustments", (request, reply) => run(request, reply, true, async (actor, hash) => {
    await adjustBalance(pool, actor.id, hash, id(request), balanceAdjustmentSchema.parse(request.body)); return { ok: true };
  }));
  app.get("/api/v1/admin/coupons", (request, reply) => run(request, reply, true, async () => readCoupons(pool, couponsQuerySchema.parse(request.query))));
  app.get("/api/v1/admin/coupons/:id", (request, reply) => run(request, reply, true, async () => {
    const couponId = id(request);
    const [coupon, redemptions, audit] = await Promise.all([readCoupon(pool, couponId), readRedemptions(pool, couponId), readAudit(pool, couponId)]);
    return couponDetailSchema.parse({ coupon, redemptions, audit });
  }));
  app.get("/api/v1/admin/coupons/:id/redemptions", (request, reply) => run(request, reply, true, async () => {
    const query = adminQuerySchema.parse(request.query); return readRedemptions(pool, id(request), query.q, query.offset, query.limit);
  }));
  app.post("/api/v1/admin/coupons", (request, reply) => run(request, reply, true, async (actor, hash) => {
    const couponId = await saveCoupon(pool, actor.id, hash, null, couponWriteSchema.parse(request.body)); return { id: couponId };
  }));
  app.patch("/api/v1/admin/coupons/:id", (request, reply) => run(request, reply, true, async (actor, hash) => {
    const couponId = await saveCoupon(pool, actor.id, hash, id(request), couponWriteSchema.parse(request.body)); return { id: couponId };
  }));
  app.delete("/api/v1/admin/coupons/:id", (request, reply) => run(request, reply, true, (actor, hash) =>
    removeCoupon(pool, actor.id, hash, id(request), catalogActionSchema.parse(request.body).version, false)));
  app.post("/api/v1/admin/coupons/:id/archive", (request, reply) => run(request, reply, true, (actor, hash) =>
    removeCoupon(pool, actor.id, hash, id(request), catalogActionSchema.parse(request.body).version, true)));
  app.post("/api/v1/coupons/redeem", (request, reply) => run(request, reply, false, async (actor, hash) => redeemCoupon(pool, actor.id, hash, redeemCouponSchema.parse(request.body))));

  // Voos são curtos: o limite por hora é próprio para não consumir o das demais ações da conta.
  async function runAviador(request: FastifyRequest, reply: FastifyReply, action: (actor: { id: string }, hash: string) => Promise<unknown>) {
    const actor = await current(request.cookies[sessionName]);
    if (actor && !await limit(`aviador:${actor.id}`, 3600)) return reply.code(429).send({ error: { code: "RATE_LIMIT", message: "Calma, piloto. Tente novamente mais tarde." } });
    return run(request, reply, false, action, { rateLimitChecked: true });
  }
  app.get("/api/v1/aviador", (request, reply) => run(request, reply, false, actor => readAviador(pool, actor.id)));
  app.post("/api/v1/aviador/rounds", (request, reply) => runAviador(request, reply, (actor, hash) =>
    placeAviadorBet(pool, actor.id, hash, aviadorBetSchema.parse(request.body))));
  app.post("/api/v1/aviador/rounds/:id/cashout", (request, reply) => runAviador(request, reply, (actor, hash) =>
    cashOutAviador(pool, actor.id, hash, id(request))));
  app.get("/api/v1/aviador/rounds/:id", (request, reply) => runAviador(request, reply, actor =>
    waitAviadorRound(pool, actor.id, id(request))));
}
