import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { emblemSchema, resourceIdSchema, couponDetailSchema } from "@croebet/shared";
import { getManagement } from "@/features/admin/server-management";
import { AdminAccess } from "@/features/admin/admin-access";
import { AdminAchievementEditor } from "@/features/admin/admin-achievement-editor";
import { ManagementUnavailable } from "@/features/admin/management-shared";

export const metadata: Metadata = { title: "Editar conquista · Admin · Croebet" };

export default async function AdminEmblemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "novo") redirect("/admin/conquistas/nova?criterio=manual");
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const emblem = await getManagement(`/admin/emblems/${id}`, emblemSchema);
  const coupon = emblem?.couponId ? (await getManagement(`/admin/coupons/${emblem.couponId}`, couponDetailSchema))?.coupon : undefined;
  return <AdminAccess section="achievements" content={emblem
    ? <AdminAchievementEditor key={`${id}:${emblem.version}`} emblem={emblem} initialCoupon={coupon} />
    : <ManagementUnavailable />} />;
}
