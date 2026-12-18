import type { Pool, PoolClient } from "pg";
import { adminShopSchema, adminShopItemSchema, shopSchema, type ShopItemWrite } from "@croebet/shared";
import { adminTransaction, audit, ManagementError } from "../admin/service.ts";
import { issuanceAccountId } from "../economy/config.ts";
import { mediaUrl } from "../media/service.ts";
import { transferCroinsInTransaction, WalletError } from "../wallet/service.ts";

type ShopRow = {
  id: string;
  name: string;
  category: string;
  price: string;
  image_id: string;
  active: boolean;
  version: number;
};
const publicItem = (row: ShopRow) => ({
  id: row.id, name: row.name, category: row.category, price: Number(row.price), active: row.active,
  imageUrl: mediaUrl(row.image_id),
});
const adminItem = (row: ShopRow) => adminShopItemSchema.parse({
  ...publicItem(row), imageId: row.image_id, version: row.version,
});

export async function readAdminShop(pool: Pool) {
  const { rows } = await pool.query<ShopRow>("select * from shop_items order by name,id");
  return adminShopSchema.parse({ items: rows.map(adminItem) });
}

async function notifyHostHat(client: PoolClient) {
  await client.query("select pg_notify('croebet_matches', $1)", [JSON.stringify({ kind: "host-hat" })]);
}

export async function saveShopItem(pool: Pool, actor: string, hash: string, input: ShopItemWrite,
  existing?: { id: string; version: number }) {
  return adminTransaction(pool, actor, hash, null, async client => {
    const before = existing
      ? (await client.query<ShopRow>("select * from shop_items where id=$1 for update", [existing.id])).rows[0]
      : undefined;
    if (existing && !before) throw new ManagementError(404, "NOT_FOUND", "Item não encontrado.");
    if (existing && before?.version !== existing.version)
      throw new ManagementError(409, "VERSION_CONFLICT", "O item foi alterado. Recarregue antes de salvar.");

    const media = await client.query("select 1 from media_assets where id=$1 and state='ready'", [input.imageId]);
    if (!media.rows.length) throw new ManagementError(400, "INVALID_IMAGE", "Escolha uma imagem da biblioteca.");

    const values = [input.name, input.category, input.imageId, input.price, input.active];
    const { rows: [after] } = existing
      ? await client.query<ShopRow>(`update shop_items set name=$1,category=$2,image_id=$3,price=$4,active=$5,version=version+1
          where id=$6 returning *`, [...values, existing.id])
      : await client.query<ShopRow>(`insert into shop_items (name,category,image_id,price,active)
          values ($1,$2,$3,$4,$5) returning *`, values);
    const item = adminItem(after);
    await audit(client, actor, item.id, existing ? "shop.updated" : "shop.created", "Catálogo da loja", {
      before: before && adminItem(before), after: item,
    });
    if (before && before.image_id !== after.image_id) await notifyHostHat(client);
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
  return shopSchema.parse({
    items: rows.map(row => ({ ...publicItem(row), owned: row.owned })),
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
    if (Number(item.price) !== price) throw new ManagementError(409, "PRICE_CHANGED", "O preço mudou. Confira o novo valor para comprar.");
    try {
      const receipt = await transferCroinsInTransaction(client, {
        scope: `shop:${accountId}`, idempotencyKey: itemId,
        from: accountId, to: issuanceAccountId, actorAccountId: accountId,
        amount: price, reason: "Compra na loja", reference: item.name,
      });
      await client.query("insert into shop_purchases (account_id,item_id,operation_id,item_name,price) values ($1,$2,$3,$4,$5)",
        [accountId, itemId, receipt.operationId, item.name, price]);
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
    if (changed.rowCount) await notifyHostHat(client);
    return readShop(client, userId);
  });
}

export async function readHostHats(client: PoolClient | Pool, ownerIds: string[]) {
  if (!ownerIds.length) return new Map<string, string>();
  const { rows } = await client.query<{ user_id: string; image_id: string }>(`
    select a.user_id,i.image_id from wallet_accounts a
    join shop_equipped_hats h on h.account_id=a.id join shop_items i on i.id=h.item_id
    where a.user_id=any($1::uuid[])`, [[...new Set(ownerIds)]]);
  return new Map(rows.map(row => [row.user_id, mediaUrl(row.image_id)]));
}
