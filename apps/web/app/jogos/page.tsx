import { publicMetadata } from "@/features/seo/metadata";
import { PageShell } from "@/components/layout/page-shell";
import { GameGrid } from "@/features/games/game-grid";
import { getAviadorState } from "@/features/games/aviador/server-aviador";



export default async function Games() {
  const secret = await getAviadorState();
  return (
    <PageShell>
      <h1 className="sr-only">Jogos</h1>
      <GameGrid extra={secret ? [{ slug: "aviador", name: "Aviador", imageUrl: "/games/aviador/cover.webp" }] : []} />
    </PageShell>
  );
}

export async function generateMetadata() { return publicMetadata("/jogos", "Jogos"); }
