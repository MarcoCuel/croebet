import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lucideIconNodes } from "@croebet/shared/lucide-icon-nodes";
import { createDatabase } from "../../dist/db/client.js";
import { grantInitialBalance } from "../../dist/modules/economy/service.js";
import { saveCoupon, removeCoupon, readAudit, readCoupon } from "../../dist/modules/admin/service.js";
import { redeemCoupon } from "../../dist/modules/admin/redeem.js";
import { readOwnAchievements, saveAchievement, changeAchievementStatus, readAchievementDefinition } from "../../dist/modules/achievements/service.js";
import { readAchievementRecipients, readEmblemCollection, readEmblemRecipients, readEmblemShowcase, readPublicEmblemGallery, saveEmblem, readEmblem, changeEmblemStatus, distributeEmblem, saveEmblemShowcase, markEmblemsSeen } from "../../dist/modules/achievements/emblems.js";
import { refreshPresence } from "../../dist/modules/matches/service.js";

test("PostgreSQL: emblemas por cupom, presença, níveis e distribuição manual compartilham a coleção", async t => {
  if (!process.env.TEST_DATABASE_URL) throw new Error("Configure TEST_DATABASE_URL com banco exclusivo identificado como test.");
  const { pool } = createDatabase(process.env.TEST_DATABASE_URL);
  const ids = [];
  let confirmedTest = false;
  t.after(async () => {
    try {
      if (confirmedTest) {
        await pool.query("delete from sessions where user_id=any($1::uuid[])", [ids]);
        await pool.query("delete from users where id=any($1::uuid[])", [ids]);
      }
    }
    finally { await pool.end(); }
  });
  assert.equal((await pool.query("select environment from application_environment where id=1")).rows[0]?.environment, "test");
  confirmedTest = true;

  async function account(role = "user") {
    const client = await pool.connect();
    const hash = randomUUID().replaceAll("-", "").repeat(2);
    const username = `E_${randomUUID().replaceAll("-", "").slice(0, 15)}`;
    try {
      await client.query("begin");
      const { rows: [user] } = await client.query("insert into users(username,display_name,password_hash,role) values($1,$1,$1,$2) returning id", [username, role]);
      await grantInitialBalance(client, user.id);
      await client.query("insert into sessions(token_hash,user_id,expires_at,idle_expires_at) values($1,$2,now()+interval '1 day',now()+interval '1 day')", [hash, user.id]);
      await client.query("commit");
      ids.push(user.id);
      return { id: user.id, hash, username };
    } catch (error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  }

  const admin = await account("admin"), earlier = await account(), later = await account(), manual = await account();
  const coupon = { code: `BETA_${randomUUID().slice(0, 8).toUpperCase()}`, amount: 4, limit: null, startsAt: null, endsAt: null, paused: false, version: 0, reason: "" };
  const couponId = await saveCoupon(pool, admin.id, admin.hash, null, coupon);
  assert.equal((await redeemCoupon(pool, earlier.id, earlier.hash, { code: coupon.code, requestId: randomUUID() })).balance, 34);

  const emblemInput = { name: "Beta Tester", description: "Participou do Beta.", imageUrl: "", icon: "award", active: true,
    couponId, futureRedemptions: true, presenceWindow: null, version: 0 };
  await assert.rejects(saveEmblem(pool, earlier.id, earlier.hash, null, emblemInput), { code: "NOT_FOUND" });
  const accidental = await saveEmblem(pool, admin.id, admin.hash, null, { ...emblemInput, name: "Criado por engano", active: false });
  assert.deepEqual(await changeEmblemStatus(pool, admin.id, admin.hash, accidental.id, accidental.version, "delete"), { ok: true });
  const beta = await saveEmblem(pool, admin.id, admin.hash, null, { ...emblemInput, color: "#42c0e3" });
  assert.equal(beta.color, "#42c0e3");
  const preview = await readEmblemRecipients(pool, beta.id, 0, true, null);
  assert.equal(preview.pending, 1);
  assert.deepEqual(preview.items.map(item => item.id), [earlier.id]);

  const historical = { type: "couponHistory", before: preview.before, version: beta.version };
  assert.equal((await distributeEmblem(pool, admin.id, admin.hash, beta.id, historical)).granted, 1);
  assert.equal((await distributeEmblem(pool, admin.id, admin.hash, beta.id, historical)).granted, 0);
  await assert.rejects(changeEmblemStatus(pool, admin.id, admin.hash, beta.id, beta.version, "delete"), { code: "EMBLEM_AWARDED" });
  const firstBadge = (await readEmblemCollection(pool, earlier.id)).items.find(item => item.id === beta.id);
  assert.ok(firstBadge?.isNew);
  assert.equal(firstBadge.color, "#42c0e3");
  await markEmblemsSeen(pool, earlier.id, firstBadge.earnedAt);
  assert.equal((await readEmblemCollection(pool, earlier.id)).items.find(item => item.id === beta.id).isNew, false);
  await assert.rejects(saveEmblemShowcase(pool, manual.id, [beta.id]), { code: "EMBLEM_NOT_OWNED" });

  assert.equal((await distributeEmblem(pool, admin.id, admin.hash, beta.id, { type: "manual", ids: [manual.id, earlier.id], reason: "Campeonato" })).granted, 1);
  const renamed = `NEW_${randomUUID().slice(0, 8).toUpperCase()}`;
  const { version } = await readCoupon(pool, couponId);
  await saveCoupon(pool, admin.id, admin.hash, couponId, { ...coupon, code: renamed, version });
  await assert.rejects(saveCoupon(pool, admin.id, admin.hash, couponId, { ...coupon, version }), { code: "VERSION_CONFLICT" });
  const request = { code: renamed, requestId: randomUUID() };
  const receipt = await redeemCoupon(pool, later.id, later.hash, request);
  assert.equal(receipt.balance, 34);
  assert.deepEqual(receipt.emblems, [{ id: beta.id, name: beta.name }]);
  assert.deepEqual((await redeemCoupon(pool, later.id, later.hash, request)).emblems, receipt.emblems);

  const { rows: [window] } = await pool.query("select now()-interval '1 minute' as start,now()+interval '1 minute' as end");
  const happyHour = await saveEmblem(pool, admin.id, admin.hash, null, { ...emblemInput, name: "Happy Hour",
    couponId: null, futureRedemptions: false, presenceWindow: { start: window.start.toISOString(), end: window.end.toISOString() } });
  assert.ok((await refreshPresence(pool, earlier.id, earlier.hash)).emblems.some(item => item.id === happyHour.id));
  assert.ok(!(await refreshPresence(pool, earlier.id, earlier.hash)).emblems?.some(item => item.id === happyHour.id));

  const achievement = await saveAchievement(pool, admin.id, admin.hash, null, {
    name: "Dias de acesso", icon: "award", metric: "accessDays", active: true, order: 0, version: 0,
    levels: [1, 2].map(target => ({ id: randomUUID(), target, description: `Acesse por ${target} dia(s).`, color: target === 1 ? "#123456" : "#abcdef", icon: target === 2 ? "heart" : null })),
  });
  await readOwnAchievements(pool, earlier.id, earlier.hash);
  const firstRecipient = (await readAchievementRecipients(pool, achievement.id, 0)).items[0];
  assert.deepEqual({ id: firstRecipient.id, source: firstRecipient.source }, { id: earlier.id, source: "progress" });
  const featured = [achievement.id, beta.id, happyHour.id];
  await saveEmblemShowcase(pool, earlier.id, featured);
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems[0].color, "#123456");
  await pool.query("insert into member_access_days(user_id,day) values($1,(now() at time zone 'America/Sao_Paulo')::date-1)", [earlier.id]);
  await readOwnAchievements(pool, earlier.id, earlier.hash);
  const { emblems } = await readEmblemShowcase(pool, earlier.id);
  assert.deepEqual(emblems.map(item => item.id), featured);
  assert.equal(emblems[0].level, 2);
  assert.equal(emblems[0].color, "#abcdef");
  assert.deepEqual(emblems[0].iconNode, lucideIconNodes.heart);
  const recipients = await readAchievementRecipients(pool, achievement.id, 0);
  assert.equal(recipients.total, 1);
  assert.deepEqual(recipients.items, [firstRecipient]);
  assert.deepEqual((await readAchievementRecipients(pool, achievement.id, 1)).items, []);
  assert.equal((await readPublicEmblemGallery(pool, earlier.username)).items.filter(item => item.id === achievement.id).length, 1);
  assert.equal((await readAudit(pool, beta.id)).items.filter(item => item.action === "emblem.distributed").length, 2);

  await changeEmblemStatus(pool, admin.id, admin.hash, beta.id, beta.version, "archive");
  const archived = await readEmblem(pool, beta.id);
  assert.ok(archived.archivedAt);
  assert.equal(archived.hasGrants, true);
  assert.equal(archived.active, false);
  assert.equal((await readEmblemRecipients(pool, beta.id, 0, false, null)).total, 3);
  await assert.rejects(distributeEmblem(pool, admin.id, admin.hash, beta.id,
    { type: "manual", ids: [admin.id], reason: "Teste" }), { code: "EMBLEM_ARCHIVED" });
  const afterArchive = await redeemCoupon(pool, admin.id, admin.hash, { code: renamed, requestId: randomUUID() });
  assert.equal(afterArchive.balance, 34);
  assert.equal(afterArchive.emblems, undefined);
  assert.equal((await readAudit(pool, beta.id)).items[0].action, "emblem.archived");

  const linkedCoupon = await saveCoupon(pool, admin.id, admin.hash, null, { ...coupon, code: `LINK_${randomUUID().slice(0, 8).toUpperCase()}` });
  await saveEmblem(pool, admin.id, admin.hash, null, { ...emblemInput, couponId: linkedCoupon });
  await assert.rejects(removeCoupon(pool, admin.id, admin.hash, linkedCoupon, 0, false), { code: "COUPON_IN_USE" });
  await removeCoupon(pool, admin.id, admin.hash, linkedCoupon, 0, true);
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems.some(item => item.id === beta.id), false);
  assert.equal((await readPublicEmblemGallery(pool, earlier.username)).items.some(item => item.id === beta.id), false);
  assert.deepEqual((await readEmblemCollection(pool, earlier.id)).showcase, [achievement.id, happyHour.id]);
  assert.equal((await redeemCoupon(pool, later.id, later.hash, request)).emblems, undefined);
  await changeEmblemStatus(pool, admin.id, admin.hash, beta.id, archived.version, "restore");
  assert.ok((await readEmblemShowcase(pool, earlier.id)).emblems.some(item => item.id === beta.id && item.earnedAt === firstBadge.earnedAt));

  const write = ({ name, icon, imageUrl, color, metric, gameId, active, order, version, levels }) => ({
    name, icon, imageUrl, color, metric, gameId, active, order, version,
    levels: levels.map(level => ({ id: level.id, target: level.target, description: level.description,
      color: level.color, icon: level.icon, imageUrl: level.imageUrl })),
  });
  const original = write(achievement);
  const oldLevel = original.levels[1];
  const { rows: [originalUnlock] } = await pool.query(
    "select unlocked_at from achievement_unlocks where level_id=$1 and user_id=$2", [oldLevel.id, earlier.id]);
  const raised = await saveAchievement(pool, admin.id, admin.hash, achievement.id, {
    ...original, levels: [original.levels[0], { ...original.levels[1], target: 3 }],
  });
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems[0].level, 1);
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems[0].earnedAt, firstRecipient.earnedAt);
  assert.deepEqual((await readAchievementRecipients(pool, achievement.id, 0)).items, [firstRecipient]);
  const { rows: [historicalLevel] } = await pool.query(`select l.retired_at, l.target, u.unlocked_at
    from achievement_levels l join achievement_unlocks u on u.level_id=l.id
    where l.id=$1 and u.user_id=$2`, [oldLevel.id, earlier.id]);
  assert.ok(historicalLevel.retired_at);
  assert.equal(Number(historicalLevel.target), 2);
  assert.deepEqual(historicalLevel.unlocked_at, originalUnlock.unlocked_at);
  const changedMetric = await saveAchievement(pool, admin.id, admin.hash, achievement.id, { ...write(raised), metric: "coupons" });
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems[0].level, 1);
  assert.equal((await readEmblemShowcase(pool, earlier.id)).emblems[0].earnedAt, firstRecipient.earnedAt);
  const paused = await saveAchievement(pool, admin.id, admin.hash, achievement.id, { ...write(changedMetric), active: false });
  assert.ok(!(await readOwnAchievements(pool, earlier.id, earlier.hash)).items.some(item => item.id === achievement.id));
  assert.deepEqual((await readEmblemCollection(pool, earlier.id)).showcase, featured);
  await assert.rejects(changeAchievementStatus(pool, admin.id, admin.hash, achievement.id, paused.version, "delete"), { code: "ACHIEVEMENT_AWARDED" });
  await changeAchievementStatus(pool, admin.id, admin.hash, achievement.id, paused.version, "archive");
  assert.deepEqual((await readEmblemCollection(pool, earlier.id)).showcase, [beta.id, happyHour.id]);
  assert.ok(!(await readPublicEmblemGallery(pool, earlier.username)).items.some(item => item.id === achievement.id));
  assert.deepEqual((await readAchievementRecipients(pool, achievement.id, 0)).items, [firstRecipient]);
  const archivedAchievement = await readAchievementDefinition(pool, achievement.id);
  assert.ok(archivedAchievement.archivedAt);
  await changeAchievementStatus(pool, admin.id, admin.hash, achievement.id, archivedAchievement.version, "restore");
  assert.deepEqual((await readEmblemCollection(pool, earlier.id)).showcase, featured);
  assert.equal((await readAudit(pool, achievement.id)).items[0].action, "achievement.restored");

  const singleRecipient = await saveEmblem(pool, admin.id, admin.hash, null, { ...emblemInput, couponId: null, futureRedemptions: false });
  await distributeEmblem(pool, admin.id, admin.hash, singleRecipient.id, { type: "manual", ids: [manual.id], reason: "Teste de histórico" });
  await pool.query("delete from sessions where user_id=$1", [manual.id]);
  await pool.query("delete from users where id=$1", [manual.id]);
  assert.equal((await readEmblemRecipients(pool, singleRecipient.id, 0, false, null)).total, 0);
  await assert.rejects(changeEmblemStatus(pool, admin.id, admin.hash, singleRecipient.id, singleRecipient.version, "delete"), { code: "EMBLEM_AWARDED" });
});
