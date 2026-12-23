import { equippedHat, equippedHatImage } from "./equipped-hat.ts";
import type { Pool, PoolClient } from "pg";
import { adminShopDetailSchema, adminShopSchema, adminShopItemSchema, shopSchema, effectiveShopPrice, type ShopPromotion, type ShopItemLifecycle, type ShopItemWrite } from "@croebet/shared";
import { adminTransaction, audit, ManagementError, readAudit } from "../admin/service.ts";
import { avatarUrl } from "../avatars/storage.ts";
import { issuanceAccountId } from "../economy/config.ts";
import { mediaUrl } from "../media/url.ts";
import { transferCroinsInTransaction, WalletError } from "../wallet/service.ts";

type ShopRow = {
  id: string;
  name: string;
  category: string;
  price: string;
  image_id: string;
  active: boolean;
  archived: boolean;
  version: number;
  promotion_enabled: boolean;
  promotion_type: ShopPromotion["type"] | null;
  promotion_amount: string | null;
  promotion_starts_at: Date | null;
  promotion_ends_at: Date | null;
};
const promotionFor = (row: ShopRow): ShopPromotion | null => row.promotion_type ? {
  enabled: row.promotion_enabled, type: row.promotion_type, amount: Number(row.promotion_amount),
  startsAt: row.promotion_starts_at?.toISOString() ?? null, endsAt: row.promotion_ends_at?.toISOString() ?? null,
} : null;
async function shopTime(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ now: Date }>("select clock_timestamp() as now");
  return row.now;
}
const publicItem = (row: ShopRow) => ({
  id: row.id, name: row.name, category: row.category, price: Number(row.price), active: row.active,
  imageUrl: mediaUrl(row.image_id),
});
const adminItem = (row: ShopRow) => adminShopItemSchema.parse({
  ...publicItem(row), promotion: promotionFor(row), imageId: row.image_id, version: row.version, archived: row.archived,
});

export async function readAdminShop(pool: Pool) {
  const { rows } = await pool.query<ShopRow>("select * from shop_items order by archived,name,id");
  return adminShopSchema.parse({ items: rows.map(adminItem) });
}

export async function readAdminShopItem(pool: Pool, id: string, { q, offset, limit }: { q: string; offset: number; limit: number }) {
  const { rows: [item] } = await pool.query<ShopRow & { total: string }>(`
    select i.*, (select count(*) from shop_purchases where item_id=i.id) as total
    from shop_items i where i.id=$1`, [id]);
  if (!item) throw new ManagementError(404, "NOT_FOUND", "Item não encontrado.");

  const [purchases, auditPage] = await Promise.all([
    pool.query<{
      operation_id: string; user_id: string | null; username: string | null; display_name: string | null;
      avatar_key: string | null; hat_image_id?: string | null; item_name: string; price: string; original_price: string | null; created_at: Date;
    }>(`
      select p.operation_id,u.id as user_id,u.username,u.display_name,u.avatar_key,${equippedHatImage} as hat_image_id,p.item_name,p.price,p.original_price,p.created_at
      from shop_purchases p join wallet_accounts a on a.id=p.account_id left join users u on u.id=a.user_id
      where p.item_id=$1 and ($2='' or u.username ilike $3 or u.display_name ilike $3)
      order by p.created_at desc,p.operation_id desc limit $4 offset $5`, [id, q, `%${q}%`, limit + 1, offset]),
    readAudit(pool, id),
  ]);
  return adminShopDetailSchema.parse({
    item: adminItem(item),
    purchases: {
      total: Number(item.total),
      hasMore: purchases.rows.length > limit,
      items: purchases.rows.slice(0, limit).map(row => ({
        operationId: row.operation_id, userId: row.user_id, username: row.username, displayName: row.display_name,
        avatarUrl: avatarUrl(row.avatar_key), ...equippedHat(row.hat_image_id), itemName: row.item_name, price: Number(row.price),
        originalPrice: row.original_price === null ? null : Number(row.original_price),
        createdAt: row.created_at.toISOString(),
      })),
    },
    audit: auditPage,
  });
}

async function notifyEquippedHat(client: PoolClient) {
  await client.query("select pg_notify('croebet_matches', $1)", [JSON.stringify({ kind: "equipped-hat" })]);
}

async function lockShopItem(client: PoolClient, id: string, version: number) {
  const { rows: [item] } = await client.query<ShopRow>("select * from shop_items where id=$1 for update", [id]);
  if (!item) throw new ManagementError(404, "NOT_FOUND", "Item não encontrado.");
  if (item.version !== version)
    throw new ManagementError(409, "VERSION_CONFLICT", "O item foi alterado. Recarregue a página.");
  return item;
}

export async function changeShopItemLifecycle(pool: Pool, actor: string, hash: string, id: string, { action, version }: ShopItemLifecycle) {
  return adminTransaction(pool, actor, hash, null, async client => {
    const before = await lockShopItem(client, id, version);
    const { rows } = await client.query("select 1 from shop_purchases where item_id=$1 limit 1", [id]);
    const purchased = rows.length > 0;
    if (action === "delete") {
      if (purchased) throw new ManagementError(409, "SHOP_ITEM_PURCHASED", "Este item já teve compras e só pode ser arquivado.");
      await client.query("delete from shop_items where id=$1", [id]);
      await audit(client, actor, id, "shop.deleted", "Catálogo da loja", { before: adminItem(before) });
    } else {
      if (action === "archive" && !purchased)
        throw new ManagementError(409, "SHOP_ITEM_WITHOUT_PURCHASES", "Itens sem compras podem ser retirados da venda ou excluídos.");
      const archived = action === "archive";
      if (before.archived !== archived) {
        const { rows: [after] } = await client.query<ShopRow>(
          "update shop_items set archived=$2,active=false,promotion_enabled=false,version=version+1 where id=$1 returning *", [id, archived]);
        await audit(client, actor, id, archived ? "shop.archived" : "shop.restored", "Catálogo da loja", {
          before: adminItem(before), after: adminItem(after),
        });
      }
    }
    return { ok: true };
  });
}

export async function saveShopItem(pool: Pool, actor: string, hash: string, input: ShopItemWrite,
  existing?: { id: string; version: number }) {
  return adminTransaction(pool, actor, hash, null, async client => {
    const before = existing ? await lockShopItem(client, existing.id, existing.version) : undefined;
    if (before?.archived && input.active)
      throw new ManagementError(409, "SHOP_ITEM_ARCHIVED", "Restaure o item antes de colocá-lo à venda.");

    const media = await client.query("select 1 from media_assets where id=$1 and state='ready'", [input.imageId]);
    if (!media.rows.length) throw new ManagementError(400, "INVALID_IMAGE", "Escolha uma imagem da biblioteca.");

    const promotion = input.promotion;
    const values = [input.name, input.category, input.imageId, input.price, input.active,
      promotion?.enabled ?? false, promotion?.type ?? null, promotion?.amount ?? null, promotion?.startsAt ?? null, promotion?.endsAt ?? null];
    const { rows: [after] } = existing
      ? await client.query<ShopRow>(`update shop_items set name=$1,category=$2,image_id=$3,price=$4,active=$5,promotion_enabled=$6,promotion_type=$7,promotion_amount=$8,promotion_starts_at=$9,promotion_ends_at=$10,version=version+1
          where id=$11 returning *`, [...values, existing.id])
      : await client.query<ShopRow>(`insert into shop_items (name,category,image_id,price,active,promotion_enabled,promotion_type,promotion_amount,promotion_starts_at,promotion_ends_at)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`, values);
    const item = adminItem(after);
    await audit(client, actor, item.id, existing ? "shop.updated" : "shop.created", "Catálogo da loja", {
      before: before && adminItem(before), after: item,
    });
    if (before && before.image_id !== after.image_id) await notifyEquippedHat(client);
    return item;
  });
}

export async function readShop(db: Pool | PoolClient, userId: string | null) {
  const { rows } = await db.query<ShopRow & { owned: boolean; equipped_hat_id: string | null }>(`
    select i.*, p.item_id is not null as owned, h.item_id as equipped_hat_id
    from shop_items i
    left join wallet_accounts a on a.user_id=$1
    left join shop_purchases p on p.account_id=a.id and p.item_id=i.id
    left join shop_equipped_hats h on h.account_id=a.id
    where i.active or p.item_id is not null
    order by i.active desc,i.name,i.id`, [userId]);
  const now = await shopTime(db);
  return shopSchema.parse({
    items: rows.map(row => {
      const promotion = row.active && !row.owned && row.promotion_enabled ? promotionFor(row) : null;
      const originalPrice = Number(row.price);
      return { ...publicItem(row), owned: row.owned, originalPrice, promotion,
        price: effectiveShopPrice(originalPrice, promotion, now.getTime()) };
    }),
    serverTime: now.toISOString(),
    equippedHatId: rows[0]?.equipped_hat_id ?? null,
  });
}

async function withShopAccount<T>(pool: Pool, userId: string, hash: string,
  action: (client: PoolClient, accountId: string) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const user = await client.query(`select 1 from users u join sessions s on s.user_id=u.id
      where u.id=$1 and s.token_hash=$2 and u.status='active' and s.expires_at>clock_timestamp()
      and s.idle_expires_at>clock_timestamp() for update of u,s`, [userId, hash]);
    if (!user.rows.length) throw new ManagementError(401, "UNAUTHENTICATED", "Entre novamente.");
    const { rows: [account] } = await client.query<{ id: string }>("select id from wallet_accounts where user_id=$1", [userId]);
    if (!account) throw new ManagementError(409, "ACCOUNT_UNAVAILABLE", "Carteira indisponível.");
    const result = await action(client, account.id);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

export async function purchaseShopItem(pool: Pool, userId: string, hash: string, itemId: string, price: number) {
  return withShopAccount(pool, userId, hash, async (client, accountId) => {
    const purchase = await client.query("select 1 from shop_purchases where account_id=$1 and item_id=$2", [accountId, itemId]);
    if (purchase.rows.length) return readShop(client, userId);

    const { rows: [item] } = await client.query<ShopRow>("select * from shop_items where id=$1 and active for share", [itemId]);
    if (!item) throw new ManagementError(409, "ITEM_UNAVAILABLE", "Este item saiu da loja.");
    const originalPrice = Number(item.price);
    const effectivePrice = effectiveShopPrice(originalPrice, promotionFor(item), (await shopTime(client)).getTime());
    if (effectivePrice !== price) throw new ManagementError(409, "PRICE_CHANGED", "O preço mudou. Confira o novo valor para comprar.");
    try {
      const receipt = await transferCroinsInTransaction(client, {
        scope: `shop:${accountId}`, idempotencyKey: itemId,
        from: accountId, to: issuanceAccountId, actorAccountId: accountId,
        amount: effectivePrice, reason: "Compra na loja", reference: item.name,
      });
      await client.query("insert into shop_purchases (account_id,item_id,operation_id,item_name,price,original_price) values ($1,$2,$3,$4,$5,$6)",
        [accountId, itemId, receipt.operationId, item.name, effectivePrice, originalPrice]);
    } catch (error) {
      if (error instanceof WalletError && error.code === "INSUFFICIENT_FUNDS")
        throw new ManagementError(409, error.code, "Saldo insuficiente para comprar este item.");
      throw error;
    }
    return readShop(client, userId);
  });
}

export async function equipShopHat(pool: Pool, userId: string, hash: string, itemId: string | null) {
  return withShopAccount(pool, userId, hash, async (client, accountId) => {
    let changed;
    if (itemId) {
      const ownsHat = await client.query(`select 1 from shop_purchases p join shop_items i on i.id=p.item_id
        where p.account_id=$1 and p.item_id=$2 and i.category='hat'`, [accountId, itemId]);
      if (!ownsHat.rows.length) throw new ManagementError(404, "NOT_OWNED", "Este chapéu ainda não está na sua coleção.");
      changed = await client.query(`insert into shop_equipped_hats (account_id,item_id) values ($1,$2)
        on conflict (account_id) do update set item_id=excluded.item_id
        where shop_equipped_hats.item_id is distinct from excluded.item_id`, [accountId, itemId]);
    } else {
      changed = await client.query("delete from shop_equipped_hats where account_id=$1", [accountId]);
    }
    if (changed.rowCount) await notifyEquippedHat(client);
    return readShop(client, userId);
  });
}
