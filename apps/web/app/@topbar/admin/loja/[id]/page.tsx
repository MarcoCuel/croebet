import { resourceIdSchema } from "@croebet/shared";
import { getInitialSession } from "@/features/auth/server-session";
import { getAdminShopDetail, readShopHistoryQuery } from "@/features/admin/server-shop";

export default async function AdminShopItemTopbar({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, session] = await Promise.all([params, getInitialSession()]);
  if (session.user?.role !== "admin") return null;

  let title = "Novo item";
  if (id !== "novo") {
    if (!resourceIdSchema.safeParse(id).success) return null;
    const data = await getAdminShopDetail(id, readShopHistoryQuery(await searchParams));
    title = data?.item.name ?? "Gerenciar item";
  }
  return <span className="truncate text-sm font-medium md:text-base">{title}</span>;
}
