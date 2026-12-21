"use client";

import { GameStatusBadge } from "@/features/games/game-status-badge";

import Link from "next/link";
import { useState } from "react";
import { getGameDefinition, type GameRecord } from "@croebet/shared";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SearchInput } from "@/components/ui/search-input";
import { AdminListHeader, AdminFilterCount } from "@/features/admin/admin-list-header";
import { GameCover } from "@/features/games/game-cover";

export function AdminGames({ games }: { games: GameRecord[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const matches = (game: GameRecord, value: string) => value === "all" || game.enabled === (value === "active");
  const visible = games.filter(game => matches(game, status) && normalize(game.name).includes(normalize(search.trim())));
  return <div className="grid min-w-0 gap-4">
    <AdminListHeader create={{ href: "/admin/jogos/novo", label: "Criar jogo" }} filterLabel="Status dos jogos" filters={<>
      {[["all", "Todos"], ["active", "Ativos"], ["inactive", "Inativos"]].map(([value, label]) => <Button key={value} size="sm" variant={status === value ? "secondary" : "ghost"} aria-pressed={status === value} onClick={() => setStatus(value)}>
        {label} {status === value && <AdminFilterCount count={games.filter(game => matches(game, value)).length} />}
      </Button>)}
    </>} search={<SearchInput aria-label="Buscar jogos no admin" placeholder="Buscar jogos…" value={search} onChange={event => setSearch(event.target.value)} />} />
    <Card className="overflow-hidden p-0 sm:p-0">
      {visible.length ? <ul aria-label="Jogos" className="divide-y divide-contrast/6">
        {visible.map(game => <li key={game.id}>
          <Link href={`/admin/jogos/${game.id}`} aria-label={game.name} className="flex items-center gap-4 p-5 transition-colors hover:bg-contrast/4 focus-visible:bg-contrast/4 focus-visible:outline-none">
            <div className="size-14 shrink-0">
              <GameCover imageUrl={game.imageUrl} name={game.name} iconClassName="size-4" />
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <span className="break-words font-semibold">{game.name}</span>
              <GameStatusBadge moduleId={game.moduleId ?? game.slug} />
              <Badge variant={game.enabled ? "default" : "secondary"}>{game.enabled ? "Ativo" : "Inativo"}</Badge>
              {game.playtestInterestCount !== undefined && (game.playtestInterestCount > 0 || getGameDefinition(game.moduleId ?? game.slug)?.developmentOnly !== false) &&
                <Badge variant="secondary">{game.playtestInterestCount} {game.playtestInterestCount === 1 ? "interessado" : "interessados"} em playtest</Badge>}
            </div>
          </Link>
        </li>)}
      </ul> : <EmptyState title="Nenhum jogo encontrado." />}
    </Card>
    <div className="grid grid-cols-2 gap-2 sm:gap-4">
      <Button asChild variant="secondary" className="justify-start px-3 pt-12 pb-4 sm:px-6 sm:pt-16 sm:pb-6">
        <Link href="/admin/jogos/laboratorio">Laboratório 3D</Link>
      </Button>
      <Button asChild variant="secondary" className="justify-start px-3 pt-12 pb-4 sm:px-6 sm:pt-16 sm:pb-6">
        <Link href="/admin/jogos/laboratorio-2d">Laboratório 2D</Link>
      </Button>
    </div>
  </div>;
}
