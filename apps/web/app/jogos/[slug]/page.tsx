import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LobbyScreen } from "@/features/games/lobby";
import { CodenamesRoom, CodenamesWords } from "@/features/games/codenames/rooms";
import { getInitialSession } from "@/features/auth/server-session";
import { GameSession } from "@/features/games/game-session";
import { gameUrl } from "@/features/games/game-url";
import { GameOverview } from "@/features/games/lobby-aside";
import { PlaytestButton } from "@/features/games/playtest-button";
import { canTestGames, getGameDefinition, gameIdSchema, matchCodeSchema, type GameRecord } from "@croebet/shared";
import { gameServerLoaders } from "@/features/games/server-registry";
import { publicMetadata, siteOrigin } from "@/features/seo/metadata";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameScreen } from "@/features/games/game-screen";
import { PageShell } from "@/components/layout/page-shell";
import { getInitialMatches, getInitialTestRoom, getPublicLobbyHost } from "@/features/games/server-matches";
import { getPublicGames } from "@/features/games/server-games";
import { getGameRankings } from "@/features/rankings/server-rankings";
import { ManagementUnavailable } from "@/features/admin/management-shared";
import { Card } from "@/components/ui/card";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ partida?: string; teste?: string; aba?: string }> };
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, { partida, teste }] = await Promise.all([params, searchParams]);
  const data = await getPublicGames(slug);
  const game = data?.items[0];
  if (!game) {
    if (partida) return { title: "Histórico da partida · Croebet", robots: { index: false, follow: false } };
    return data ? { title: "Página não encontrada · Croebet", robots: { index: false } } : {};
  }
  const gamePath = gameUrl(encodeURIComponent(game.slug));
  const [metadata, host] = await Promise.all([
    publicMetadata(gamePath, game.name, game.seo, `${gamePath}/og?v=2`),
    partida && teste !== "1" ? getPublicLobbyHost(partida, game.moduleId ?? game.slug) : null,
  ]);
  if (!host) return metadata;

  const description = `${host} convidou você para jogar ${game.name}.`;
  const url = new URL(gameUrl(encodeURIComponent(game.slug), { code: partida }), siteOrigin()).href;
  return {
    ...metadata,
    description,
    openGraph: { ...metadata.openGraph, description, url },
    twitter: { ...metadata.twitter, description },
  };
}
async function renderTestGame(game: GameRecord, code?: string) {
  const [room, rankings] = await Promise.all([
    code ? getInitialTestRoom(code, gameUrl(encodeURIComponent(game.slug))) : null,
    getGameDefinition(game.moduleId ?? game.slug)?.ranked === false ? undefined : getGameRankings(game),
  ]);
  if (code && !room) return <PageShell><ManagementUnavailable /></PageShell>;
  if (room && (room.game !== (game.moduleId ?? game.slug) || !room.development)) notFound();
  return <PageShell><GameSession key={code ?? "new"} game={game} initialRoom={room} rankings={rankings} development/></PageShell>;
}

export default async function Game({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  if (query.partida !== undefined && !matchCodeSchema.safeParse(query.partida).success) {
    redirect(gameUrl(encodeURIComponent(slug)));
  }
  const data = await getPublicGames(slug);
  const moduleId = data?.items[0]?.moduleId ?? slug;
  if (moduleId === "codenames" && data?.items[0]) {
    const game = data.items[0];
    const words = query.aba === "palavras";
    const development = query.teste === "1" && !words;
    if (development && !query.partida) {
      const session = await getInitialSession();
      if (!session.ready) return <PageShell><ManagementUnavailable /></PageShell>;
      if (!canTestGames(session.user?.role)) redirect(gameUrl(game.slug));
    }
    if (query.partida && !words) {
      const initial = await getInitialMatches(query.partida, "codenames");
      if (initial.replay?.match.game === "codenames") {
        return <PageShell><GameScreen slug={slug} game={game} initial={initial} /></PageShell>;
      }
      return <PageShell><CodenamesRoom key={query.partida} game={game} code={query.partida} /></PageShell>;
    }
    const base = gameUrl(game.slug);
    const initial = await getInitialMatches(undefined, "codenames");
    return <PageShell>
      <LobbyScreen key={words ? "words" : "rooms"} game={game} initial={initial} development={development}
        navigation={<nav className="flex gap-1" aria-label="Codenames">
          <Button size="sm" variant={words ? "ghost" : "secondary"} asChild><Link href={base} aria-current={words ? undefined : "page"}>Salas</Link></Button>
          <Button size="sm" variant={words ? "secondary" : "ghost"} asChild><Link href={`${base}?aba=palavras`} aria-current={words ? "page" : undefined}>Palavras</Link></Button>
        </nav>}
        secondaryContent={words ? <CodenamesWords /> : undefined} />
    </PageShell>;
  }
  const definition=getGameDefinition(moduleId);
  const registered=gameIdSchema.safeParse(moduleId);
  const loadInitial=registered.success?gameServerLoaders[registered.data]:undefined;
  let canOpenDevelopmentOnly=false;
  if(query.teste==="1" || definition?.developmentOnly){
    const session=await getInitialSession();
    if(!session.ready)return <PageShell><ManagementUnavailable /></PageShell>;
    if (query.teste === "1") {
      if (!session.user) redirect(gameUrl(encodeURIComponent(slug)));
      if (!canTestGames(session.user.role)) notFound();
    }
    canOpenDevelopmentOnly=!!definition?.developmentOnly && canTestGames(session.user?.role);
  }
  if(data?.items[0] && loadInitial && (canOpenDevelopmentOnly || query.teste==="1" || (definition?.developmentOnly && !!query.partida)))return renderTestGame(data.items[0], query.partida);
  const archivedInitial = query.partida ? await (loadInitial ? loadInitial(query.partida) : getInitialMatches(query.partida)) : null;
  if(data?.items[0] && (archivedInitial?.lobby?.development || archivedInitial?.match?.development))return renderTestGame(data.items[0], query.partida);
  if (archivedInitial?.replay) return <PageShell><h1 className="sr-only">{data?.items[0]?.name ?? "Histórico da partida"}</h1><GameScreen slug={archivedInitial.replay.match.game ?? "flip7"} game={data?.items[0] ?? null} initial={archivedInitial} /></PageShell>;
  if (data && data.items.length === 0) notFound();
  if (data && (!loadInitial || definition?.developmentOnly)) {
    const game = data.items[0];
    return (
      <PageShell className="grid content-start items-start gap-4 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <GameOverview game={game} definition={definition ?? undefined} comingSoon />
        <Card className="flex justify-center py-10 md:py-30">
          <PlaytestButton gameId={game.id} />
        </Card>
      </PageShell>
    );
  }
  const initial = data ? archivedInitial ?? (loadInitial?await loadInitial(query.partida):null) : null;
  const rankings = data && !definition?.beta && definition?.ranked !== false && initial && !initial.match && !initial.replay && !initial.unavailable
    ? await getGameRankings(data.items[0])
    : undefined;
  return <PageShell>{data ? <><h1 className="sr-only">{data.items[0].name}</h1><GameScreen slug={slug} game={data.items[0]} initial={initial!} rankings={rankings} /></> : <ManagementUnavailable />}</PageShell>;
}
