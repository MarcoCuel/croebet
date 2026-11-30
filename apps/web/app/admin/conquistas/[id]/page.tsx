import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { achievementDefinitionSchema, gamesSchema, resourceIdSchema } from "@croebet/shared";
import { getManagement } from "@/features/admin/server-management";
import { AdminAccess } from "@/features/admin/admin-access";
import { AdminAchievementEditor } from "@/features/admin/admin-achievement-editor";
import { ManagementUnavailable } from "@/features/admin/management-shared";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `${id === "nova" ? "Criar conquista" : "Editar conquista"} · Admin · Croebet` };
}

export default async function AdminAchievementPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ criterio?: string }>;
}) {
  const { id } = await params;
  if (id !== "nova" && !resourceIdSchema.safeParse(id).success) notFound();
  if (id === "nova") {
    const manual = (await searchParams).criterio === "manual";
    const games = await getManagement("/admin/games", gamesSchema);
    return <AdminAccess section="achievements" content={games
      ? <AdminAchievementEditor key={manual ? "manual" : "progress"} games={games.items} manual={manual} />
      : <ManagementUnavailable />} />;
  }
  const [achievement, games] = await Promise.all([
    getManagement(`/admin/achievements/${id}`, achievementDefinitionSchema),
    getManagement("/admin/games", gamesSchema),
  ]);
  return <AdminAccess section="achievements" content={achievement && games
    ? <AdminAchievementEditor key={`${id}:${achievement.version}`} achievement={achievement} games={games.items} />
    : <ManagementUnavailable />} />;
}
