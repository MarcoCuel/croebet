"use client";

import type { AdminShopDetail } from "@croebet/shared";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { formatBalance } from "@/features/wallet/wallet";
import { adminDate, ListPagination, ManagementSearch, type ListQuery } from "./management-shared";

export function ShopPurchaseHistory({ itemId, purchases, query }: {
  itemId: string;
  purchases: AdminShopDetail["purchases"];
  query: ListQuery;
}) {
  const base = `/admin/loja/${itemId}`;
  return <Card className="min-w-0">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Histórico de compras</h2>
        <Badge variant="secondary">{formatBalance.format(purchases.total)} {purchases.total === 1 ? "compra" : "compras"}</Badge>
      </div>
      <div className="w-full sm:w-64">
        <ManagementSearch key={query.q} base={base} query={query} label="Buscar comprador" placeholder="Buscar comprador" />
      </div>
    </div>
    {purchases.items.length > 0 ? <div className="overflow-x-auto" data-lenis-prevent>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted"><tr>
          <th scope="col" className="py-3 font-medium">Comprador</th>
          <th scope="col" className="px-4 py-3 font-medium">Data da compra</th>
          <th scope="col" className="px-4 py-3 font-medium">Item na compra</th>
          <th scope="col" className="py-3 text-right font-medium">Croins pagos</th>
        </tr></thead>
        <tbody>{purchases.items.map(purchase => {
          const { userId, username, displayName, avatarUrl, equippedHatUrl } = purchase;
          const profile = { username, name: displayName ?? username ?? "Conta removida", avatarUrl, equippedHatUrl };
          return <tr key={purchase.operationId} className="border-t border-contrast/6">
            <td className="py-3">
              {userId && username ? <ProfileLink href={`/admin/usuarios/${userId}`} profile={profile} className="flex w-fit items-center gap-3">
                <ProfileAvatar profile={profile} size="md" className="shrink-0" />
                <span>
                  <span data-profile-name className="block font-medium">{profile.name}</span>
                  <span className="block text-xs text-muted">@{username}</span>
                </span>
              </ProfileLink> : <span className="text-muted">{profile.name}</span>}
            </td>
            <td className="whitespace-nowrap px-4 py-3 text-muted"><time dateTime={purchase.createdAt}>{adminDate(purchase.createdAt)}</time></td>
            <td className="px-4 py-3">{purchase.itemName}</td>
            <td className="py-3 text-right tabular-nums">{formatBalance.format(purchase.price)}
              {purchase.originalPrice !== null && purchase.originalPrice > purchase.price && <span className="block text-xs text-muted"><span className="line-through">{formatBalance.format(purchase.originalPrice)}</span> · −{formatBalance.format(purchase.originalPrice - purchase.price)}</span>}
            </td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="py-3 text-sm text-muted">
      {query.q ? "Nenhuma compra encontrada para essa busca." : query.offset ? "Nenhuma compra nesta página." : "Nenhuma compra registrada."}
    </p>}
    {(query.offset > 0 || purchases.hasMore) && <ListPagination base={base} query={query} hasMore={purchases.hasMore} />}
  </Card>;
}
