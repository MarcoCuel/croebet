"use client";

import { useId, useState } from "react";
import { Trophy, ChartNoAxesColumn, Layers, CircleAlert } from "lucide-react";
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
  points: {
    tab: "Pontuação",
    empty: "Nenhuma pontuação",
    description: "Os pontos conquistados nas partidas oficiais aparecerão aqui.",
    icon: ChartNoAxesColumn,
  },
  wins: {
    tab: "Vitórias",
    empty: "Nenhuma vitória",
    description: "Seja o primeiro a conquistar uma vitória.",
    icon: Trophy,
  },
  flip7s: {
    tab: "Flip 7",
    empty: "Nenhum Flip 7",
    description: "Seja o primeiro a completar um Flip 7.",
    icon: Layers,
  },
};

type GameRankingCategory = keyof typeof labels;

export type GameRankings = {
  wins: Ranking | null;
  flip7s?: Ranking | null;
  points?: Ranking | null;
};

export function GameRanking({
  gameName,
  rankings,
  className,
}: {
  gameName: string;
  rankings?: GameRankings;
  className?: string;
}) {
  const titleId = useId();

  const [selectedCategory, setSelectedCategory] =
    useState<GameRankingCategory>();

  const compact = rankings?.points !== undefined;

  const categories: GameRankingCategory[] = compact
    ? ["points", "wins"]
    : rankings?.flip7s !== undefined
      ? ["wins", "flip7s"]
      : ["wins"];

  const category =
    selectedCategory && categories.includes(selectedCategory)
      ? selectedCategory
      : categories[0];

  const label = labels[category];
  const EmptyIcon = label.icon;

  const data = rankings?.[category];
  const shown = data?.items ?? [];
  const own = data?.own ?? null;

  const ownOutside =
    own && !shown.some((item) => item.userId === own.userId)
      ? own
      : null;

  const rows =
    compact && ownOutside ? [...shown, ownOutside] : shown;

  const amount = (value: number) =>
    `${format.format(value)}${compact ? "" : "x"}`;

  return (
    <Card
      asChild
      className={cn("flex min-w-0 flex-col gap-3 p-0", className)}
    >
      <section aria-labelledby={titleId}>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 p-4 pb-0">
          <h2
            id={titleId}
            className="text-lg font-semibold leading-tight"
          >
            {categories.length > 1 ? "Ranking" : "Mais vitoriosos"}
          </h2>

          {categories.length > 1 && (
            <div
              role="group"
              aria-label="Categoria do ranking"
              className="flex shrink-0 gap-2"
            >
              {categories.map((key) => (
                <Button
                  key={key}
                  type="button"
                  variant={key === category ? "secondary" : "ghost"}
                  size="sm"
                  className="min-h-9 px-2 text-sm font-medium"
                  aria-pressed={key === category}
                  onClick={() => setSelectedCategory(key)}
                >
                  {labels[key].tab}
                </Button>
              ))}
            </div>
          )}
        </div>

        {!data ? (
          <EmptyState
            title="Ranking indisponível"
            description="Não foi possível carregar o ranking."
            icon={<CircleAlert className="size-6" />}
          />
        ) : !rows.length ? (
          <EmptyState
            title={label.empty}
            description={label.description}
            icon={<EmptyIcon className="size-6" />}
          />
        ) : (
          <>
            <ol
              key={category}
              aria-label={
                category === "flip7s"
                  ? "Ranking de Flip 7 completados"
                  : `Ranking de ${label.tab.toLowerCase()} em ${gameName}`
              }
              className="min-h-0 space-y-1 overflow-y-auto"
              tabIndex={0}
              data-lenis-prevent
            >
              {rows.map((item) => (
                <li
                  key={item.userId}
                  value={item.position}
                  className="flex items-center gap-3 border-t border-contrast/6 p-2 first:border-0"
                >
                  <span
                    className="w-6 shrink-0 text-center text-xs font-semibold text-muted tabular-nums"
                    aria-hidden={!compact}
                  >
                    {item.position}
                  </span>

                  <ProfileLink
                    profile={{ ...item, name: item.displayName }}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    {!compact && (
                      <UserAvatar
                        username={item.username}
                        equippedHatUrl={item.equippedHatUrl}
                        size="sm"
                        className="shrink-0"
                        aria-hidden="true"
                      >
                        <AvatarImage
                          src={item.avatarUrl ?? undefined}
                        />

                        <AvatarFallback className="bg-contrast/6">
                          {item.displayName.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </UserAvatar>
                    )}

                    <span
                      data-profile-name
                      className="min-w-0 truncate text-sm font-medium"
                      title={item.displayName}
                    >
                      {item.displayName}

                      {!compact && item.userId === own?.userId && (
                        <Badge className="ml-2 px-2 py-1">
                          Você
                        </Badge>
                      )}
                    </span>
                  </ProfileLink>

                  <span className="mr-2 shrink-0 text-sm font-semibold tabular-nums">
                    {amount(item.value)}
                  </span>
                </li>
              ))}
            </ol>

            {!compact && ownOutside && (
              <p className="shrink-0 border-t border-contrast/6 p-4 text-sm text-muted">
                Sua posição:{" "}
                <span className="font-semibold text-foreground">
                  {ownOutside.position}º
                </span>

                <span className="float-right text-foreground">
                  {amount(ownOutside.value)}
                </span>
              </p>
            )}
          </>
        )}
      </section>
    </Card>
  );
}