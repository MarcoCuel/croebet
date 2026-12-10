import { notFound } from "next/navigation";
import { AdminAccess } from "@/features/admin/admin-access";
import { dixitDeckEditorSchema, gameSchema, resourceIdSchema, spyfallLocationEditorSchema } from "@croebet/shared";
import { getManagement } from "@/features/admin/server-management";
import { AdminGameEditor } from "@/features/admin/admin-game-editor";
import { ManagementUnavailable } from "@/features/admin/management-shared";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: `${id === "novo" ? "Criar jogo" : "Editar jogo"} · Admin · Croebet` };
}
export default async function EditGamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === "novo") return <AdminAccess section="games" content={<AdminGameEditor />} />;
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const game = await getManagement(`/admin/games/${encodeURIComponent(id)}`, gameSchema);
  const dixitDeck = game?.moduleId === "dixit"
    ? await getManagement(`/admin/games/${game.id}/dixit-deck`, dixitDeckEditorSchema)
    : undefined;
  const spyfallLocations = game?.moduleId === "spyfall"
    ? await getManagement(`/admin/games/${game.id}/spyfall-locations`, spyfallLocationEditorSchema)
    : undefined;
  return <AdminAccess section="games" content={game
    ? <AdminGameEditor key={game.id} game={game} dixitDeck={dixitDeck} spyfallLocations={spyfallLocations} />
    : <ManagementUnavailable />} />;
}
