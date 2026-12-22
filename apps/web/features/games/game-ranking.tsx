"use client";

import { useId, useState } from "react";
import type { Ranking } from "@croebet/shared";
import { ProfileLink } from "@/features/profile/profile-link";
import { AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserAvatar } from "@/features/profile/user-avatar";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const format = new Intl.NumberFormat("pt-BR");

const labels = {
  points: { tab: "Pontuação", empty: "Ninguém pontuou ainda", description: "Os pontos das partidas oficiais aparecem aqui." },
  wins: { tab: "Vitórias", empty: "Ninguém venceu ainda", description: "A primeira vitória pode ser sua." },
  flip7s: { tab: "Flip 7", empty: "Ninguém fez Flip 7 ainda", description: "Complete sete cartas numéricas na mesma rodada." },
};
type GameRankingCategory = keyof typeof labels;
export type GameRankings = { wins: Ranking | null; flip7s?: Ranking | null; points?: Ranking | null };

export function GameRanking({ gameName, rankings, className }: { gameName: string; rankings?: GameRankings; className?: string }) {
  const titleId = useId();
  const [selectedCategory, setSelectedCategory] = useState<GameRankingCategory>();
  const compact = rankings?.points !== undefined;
  const categories: GameRankingCategory[] = compact ? ["points", "wins"] : rankings?.flip7s !== undefined ? ["wins", "flip7s"] : ["wins"];
  const category = selectedCategory && categories.includes(selectedCategory) ? selectedCategory : categories[0];
  const label = labels[category];
  const data = rankings?.[category];
  const shown = data?.items ?? [];
  const own = data?.own ?? null;
  const ownOutside = own && !shown.some(item => item.userId === own.userId) ? own : null;
  const rows = compact && ownOutside ? [...shown, ownOutside] : shown;
  const amount = (value: number) => `${format.format(value)}${compact ? "" : "x"}`;
  return <Card asChild className={cn("flex min-w-0 flex-col gap-3 p-0", className)}>
    <section aria-labelledby={titleId}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 p-4 pb-0">
        <h2 id={titleId} className="text-lg font-semibold leading-tight">{categories.length > 1 ? "Ranking" : "Mais vitoriosos"}</h2>
        {categories.length > 1 && <div role="group" aria-label="Categoria do ranking" className="flex shrink-0 gap-2">
          {categories.map(key => <Button key={key} type="button" variant={key === category ? "secondary" : "ghost"} size="sm" className="min-h-9 px-2 text-sm font-medium" aria-pressed={key === category} onClick={() => setSelectedCategory(key)}>
            {labels[key].tab}
          </Button>)}
        </div>}
      </div>
      {!data ? <p className="px-4 pb-4 text-sm text-muted">Ranking indisponível agora.</p> : !rows.length ? <EmptyState title={label.empty} description={label.description} /> : <>
        <ol key={category} aria-label={category === "flip7s" ? "Ranking de Flip 7 completados" : `Ranking de ${label.tab.toLowerCase()} em ${gameName}`} className="min-h-0 space-y-1 overflow-y-auto" tabIndex={0} data-lenis-prevent>
          {rows.map(item => <li key={item.userId} value={item.position} className="flex items-center gap-3 p-2 border-t border-contrast/6 first:border-0">
            <span className="w-6 shrink-0 text-center text-xs font-semibold text-muted tabular-nums" aria-hidden={!compact}>{item.position}</span>
            <ProfileLink profile={{ ...item, name: item.displayName }} className="flex min-w-0 flex-1 items-center gap-3">
              {!compact && <UserAvatar username={item.username} equippedHatUrl={item.equippedHatUrl} size="sm" className="shrink-0" aria-hidden="true"><AvatarImage src={item.avatarUrl ?? undefined} /><AvatarFallback className="bg-contrast/6">{item.displayName.slice(0, 2).toUpperCase()}</AvatarFallback></UserAvatar>}
              <span data-profile-name className="min-w-0 truncate text-sm font-medium" title={item.displayName}>{item.displayName}{!compact && item.userId === own?.userId && <Badge className="py-1 px-2 ml-2">Você</Badge>}</span>
            </ProfileLink>
            <span className="shrink-0 text-sm font-semibold tabular-nums mr-2">{amount(item.value)}</span>
          </li>)}
        </ol>
        {!compact && ownOutside && <p className="shrink-0 border-t border-contrast/6 p-4 text-sm text-muted">Sua posição: <span className="font-semibold text-foreground">{ownOutside.position}º</span><span className="float-right text-foreground">{amount(ownOutside.value)}</span></p>}
      </>}
    </section>
  </Card>;
}
