import { GameStatusBadge } from "./game-status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import Link from "next/link";
import { Heading } from "@/components/shared/heading";
import { GameCover } from "@/features/games/game-cover";
import { getPublicGames } from "@/features/games/server-games";
import { ManagementUnavailable } from "@/features/admin/management-shared";

type Tile = { slug: string; name: string; imageUrl: string | null };

/** `extra` acrescenta jogos fora do catálogo administrativo, como os desbloqueados pela conta. */
export async function GameGrid({ sort, extra = [] }: { sort?: "most-played"; extra?: Tile[] }) {
  const data = sort ? await getPublicGames(undefined, sort) : await getPublicGames();
  if (!data) return <ManagementUnavailable />;
  const items: (Tile & { moduleId?: string })[] = [...data.items, ...extra];
  if (!items.length) return <EmptyState title="Nenhum jogo disponível." />;
  return <ul className="grid gap-4 grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
    {items.map(game => <li key={game.slug}>
      <Link className="group relative isolate block aspect-square overflow-hidden rounded-panel @container" href={`/jogos/${game.slug}`}>
        {!extra.some(item => item.slug === game.slug) && <GameStatusBadge moduleId={game.moduleId ?? game.slug} className="absolute top-3 right-3 z-10" />}
        <GameCover imageUrl={game.imageUrl} name={game.name} />
        {game.imageUrl && <span className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/40 via-transparent to-transparent" aria-hidden="true" />}
        <Heading variant="cover" asChild className={`absolute inset-x-0 bottom-0 p-3.5 sm:p-4 xl:p-6 ${game.imageUrl ? "text-white" : "text-foreground"}`}><span>{game.name}</span></Heading>
      </Link>
    </li>)}
  </ul>;
}
