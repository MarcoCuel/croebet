import { resourceIdSchema } from "@croebet/shared";
import { notFound } from "next/navigation";
import { AdminAccess } from "@/features/admin/admin-access";
import { ShopItemEditor } from "@/features/admin/admin-shop";
import { ShopPurchaseHistory } from "@/features/admin/shop-purchase-history";
import { AuditHistory, ManagementUnavailable } from "@/features/admin/management-shared";
import { getAdminShopDetail, readShopHistoryQuery } from "@/features/admin/server-shop";

export const metadata = { title: "Gerenciar item · Loja · Admin · Croebet" };

export default async function AdminShopItemPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (id === "novo") return <AdminAccess section="shop" content={<ShopItemEditor />} />;
  if (!resourceIdSchema.safeParse(id).success) notFound();

  const query = readShopHistoryQuery(await searchParams);
  const data = await getAdminShopDetail(id, query);
  return <AdminAccess section="shop" content={data ? <ShopItemEditor key={`${id}:${data.item.version}`} initial={data.item} purchaseCount={data.purchases.total}>
    <ShopPurchaseHistory itemId={id} purchases={data.purchases} query={query} />
    <AuditHistory targetId={id} initial={data.audit} />
  </ShopItemEditor> : <ManagementUnavailable />} />;
}
