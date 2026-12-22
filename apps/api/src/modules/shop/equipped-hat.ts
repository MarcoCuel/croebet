import type { Pool } from "pg";
import { mediaUrl } from "../media/url.ts";

// Reuse the user projection in lists and snapshots, in the same database read.
export const equippedHatImage = `(select i.image_id from wallet_accounts a
  join shop_equipped_hats h on h.account_id=a.id join shop_items i on i.id=h.item_id
  where a.user_id=u.id and u.status='active')`;

export function equippedHat(imageId: string | null | undefined) {
  return imageId ? { equippedHatUrl: mediaUrl(imageId) } : {};
}

export async function readEquippedHat(client: Pick<Pool, "query">, userId: string) {
  const { rows: [user] } = await client.query<{ hat_image_id: string | null }>(
    `select ${equippedHatImage} as hat_image_id from users u where u.id=$1`, [userId],
  );
  return equippedHat(user?.hat_image_id);
}
