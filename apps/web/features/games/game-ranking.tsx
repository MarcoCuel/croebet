"use client";

import { useId } from "react";
import type { Ranking } from "@croebet/shared";
import { ProfileLink } from "@/features/profile/profile-link";
import { AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserAvatar } from "@/features/profile/user-avatar";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";

const format = new Intl.NumberFormat("pt-BR");

const labels = {
  wins: { title: "Mais vitoriosos", unit: "vitórias", singular: "vitória", empty: "Ninguém venceu ainda", description: "A primeira vitória pode ser sua." },
  flip7s: { title: "Mais Flip 7", unit: "Flip 7", empty: "Ninguém fez Flip 7 ainda", description: "Complete sete cartas numéricas na mesma rodada." },
} satisfies Record<string, { title: string; unit: string; singular?: string; empty: string; description: string }>;
type GameRankingCategory = keyof typeof labels;
export type GameRankings = { wins: Ranking | null; flip7s?: Ranking | null };

export function GameRanking({ gameName, category, data, className }: { gameName: string; category: GameRankingCategory; data: Ranking | null; className?: string }) {
  const titleId = useId();
  const label = labels[category];
  const shown = data?.items ?? [];
  const own = data?.own ?? null;
  const ownOutside = own && !shown.some(item => item.userId === own.userId) ? own : null;
  const amount = (value: number) => <>{format.format(value)}x</>;
  return <Card asChild className={cn("flex min-w-0 flex-col gap-3 p-0", className)}>
    <section aria-labelledby={titleId}>
      <div className="flex shrink-0 items-start justify-between gap-3 p-4 pb-0">
        <h2 id={titleId} className="text-lg font-semibold leading-tight">{label.title}</h2>
      </div>
      {!data ? <p className="px-4 pb-4 text-sm text-muted">Ranking indisponível agora.</p> : !shown.length ? <EmptyState title={label.empty} description={label.description} /> : <>
        <ol aria-label={category === "wins" ? `Ranking de vitórias em ${gameName}` : "Ranking de Flip 7 completados"} className="min-h-0 space-y-1 overflow-y-auto" tabIndex={0} data-lenis-prevent>
          {shown.map(item => <li key={item.userId} className="flex items-center gap-3 p-2 border-t border-contrast/6 first:border-0">
            <span className="w-6 shrink-0 text-center text-xs font-semibold text-muted tabular-nums" aria-hidden="true">{item.position}</span>
            <ProfileLink profile={{ ...item, name: item.displayName }} className="flex min-w-0 flex-1 items-center gap-3">
              <UserAvatar username={item.username} className="size-8 shrink-0" aria-hidden="true"><AvatarImage src={item.avatarUrl ?? undefined} /><AvatarFallback className="bg-contrast/6 text-[0.625rem]">{item.displayName.slice(0, 2).toUpperCase()}</AvatarFallback></UserAvatar>
              <span data-profile-name className="min-w-0 truncate text-sm font-medium" title={item.displayName}>{item.displayName}{item.userId === own?.userId && <Badge className="py-1 px-2 ml-2">Você</Badge>}</span>
            </ProfileLink>
            <span className="shrink-0 text-sm font-semibold tabular-nums mr-2">{amount(item.value)}</span>
          </li>)}
        </ol>
        {ownOutside && <p className="shrink-0 border-t border-contrast/6 p-4 text-sm text-muted">Sua posição: <span className="font-semibold text-foreground">{ownOutside.position}º</span><span className="float-right text-foreground">{amount(ownOutside.value)}</span></p>}
      </>}
    </section>
  </Card>;
}
