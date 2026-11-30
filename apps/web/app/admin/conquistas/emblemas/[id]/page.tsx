import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { emblemSchema, emblemCatalogSchema, resourceIdSchema, couponDetailSchema } from "@croebet/shared";
import { getManagement } from "@/features/admin/server-management";
import { AdminAccess } from "@/features/admin/admin-access";
import { AdminEmblemEditor } from "@/features/admin/admin-emblem-editor";
import { ManagementUnavailable } from "@/features/admin/management-shared";

export const metadata: Metadata = { title: "Emblema · Admin · Croebet" };

export default async function AdminEmblemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "novo") {
    const catalog = await getManagement("/admin/emblems", emblemCatalogSchema);
    return <AdminAccess section="achievements" content={catalog ? <AdminEmblemEditor /> : <ManagementUnavailable />} />;
  }
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const emblem = await getManagement(`/admin/emblems/${id}`, emblemSchema);
  const coupon = emblem?.couponId ? (await getManagement(`/admin/coupons/${emblem.couponId}`, couponDetailSchema))?.coupon : undefined;
  return <AdminAccess section="achievements" content={emblem
    ? <AdminEmblemEditor key={`${id}:${emblem.version}`} initial={emblem} initialCoupon={coupon} />
    : <ManagementUnavailable />} />;
}
