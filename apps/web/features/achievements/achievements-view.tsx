
"use client";

import { useState } from "react";
import {
  achievementMetrics,
  type Achievements,
} from "@croebet/shared";
import { Check, ArrowUpRight, Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { EmblemArt } from "./emblem-art";
import { cn } from "@/lib/utils";

const format = new Intl.NumberFormat("pt-BR");

type Achievement = Achievements["items"][number];
type Filter = "all" | "progress" | "completed";

const filters = [
  { id: "all", label: "Todas" },
  { id: "progress", label: "Em progresso" },
  { id: "completed", label: "Concluídas" },
] as const;

function isCompleted(item: Achievement) {
  return (
    item.levels.length > 0 &&
    item.levels.every((level) => level.unlockedAt)
  );
}

export function AchievementsView({
  data,
}: {
  data: Achievements;
}) {
  const [filter, setFilter] = useState<Filter>("all");

  const items = data.items.filter((item) => {
    if (filter === "completed") return isCompleted(item);
    if (filter === "progress") return !isCompleted(item);
    return true;
  });

  if (!data.items.length) {
    return <EmptyState title="Nenhuma conquista publicada." />;
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-1">
        {filters.map(({ id, label }) => (
          <Button
            key={id}
            size="sm"
            variant={filter === id ? "secondary" : "ghost"}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {items.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="min-w-0">
              <AchievementCard item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={
            filter === "completed"
              ? "Nenhuma conquista concluída."
              : "Nenhuma conquista em progresso."
          }
        />
      )}
    </div>
  );
}

function AchievementCard({ item }: { item: Achievement }) {
  const {
    name,
    iconNode,
    imageUrl,
    color,
    current,
    metric,
    levels,
  } = item;

  const latest = levels.findLastIndex(
    (level) => level.unlockedAt,
  );

  const level = latest + 1;
  const earned = levels[latest];
  const completed = isCompleted(item);

  const milestone =
    levels.find((level) => !level.unlockedAt) ??
    levels.at(-1);

  if (!milestone) return null;

  const displayColor = earned?.color ?? color;

  const emblem = {
    imageUrl:
      earned?.imageUrl ||
      (earned?.iconNode ? "" : imageUrl),
    iconNode: earned?.iconNode ?? iconNode,
    color: displayColor,
  };

  const progress = completed
    ? milestone.target
    : Math.min(current, milestone.target);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Card
          asChild
          className="group relative grid h-full w-full cursor-pointer gap-4 text-center transition-colors hover:bg-contrast/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <Button variant="ghost">
            {completed ? (
              <Check
                className="absolute top-3 right-3 size-4 text-tertiary"
                aria-label="Concluída"
              />
            ) : (
              <ArrowUpRight
                className="absolute top-3 right-3 size-4 text-muted transition-colors group-hover:text-foreground"
                aria-hidden="true"
              />
            )}

            <EmblemArt
              emblem={emblem}
              className={cn(
                "mx-auto size-24 transition-transform group-hover:scale-105",
                level === 0 && "opacity-50 grayscale",
              )}
            />

            <div className="grid content-start gap-1">
              <h3 className="text-sm font-semibold wrap-anywhere">
                {name}
              </h3>

              <span className="text-xs text-muted">
                {completed
                  ? "Concluída"
                  : level > 0
                    ? `Nível ${level}`
                    : "Não desbloqueada"}
              </span>
            </div>

            <div className="mt-auto grid gap-2">
              <div
                role="progressbar"
                aria-label={name}
                aria-valuemin={0}
                aria-valuemax={milestone.target}
                aria-valuenow={progress}
                aria-valuetext={`${format.format(progress)} de ${format.format(milestone.target)} ${achievementMetrics[metric].unit}`}
                className="h-1.5 overflow-hidden rounded-full bg-contrast/6"
              >
                <div
                  className="h-full rounded-full transition-[width]"
                  style={{
                    width: `${(progress / milestone.target) * 100}%`,
                    backgroundColor:
                      displayColor ?? "var(--color-brand)",
                  }}
                />
              </div>

              <span className="text-xs text-muted tabular-nums">
                {format.format(progress)} /{" "}
                {format.format(milestone.target)}
              </span>
            </div>
          </Button>
        </Card>
      </DialogTrigger>

      <DialogContent>
        <div className="grid gap-6">
          <div className="grid justify-items-center gap-2 text-center">
            <EmblemArt
              emblem={emblem}
              className="size-28"
            />

            <DialogTitle className="pr-0">
              {name}
            </DialogTitle>

            <DialogDescription className="mt-0">
              {level} de {levels.length} níveis conquistados
            </DialogDescription>
          </div>

          <div className="grid gap-3">
            <h3 className="text-sm font-medium">
              Níveis
            </h3>

            <ol className="grid gap-2">
              {levels.map((entry, index) => {
                const unlocked = Boolean(entry.unlockedAt);

                return (
                  <li
                    key={entry.id}
                    className="flex items-center gap-3 rounded-panel bg-contrast/6 p-3"
                  >
                    <EmblemArt
                      emblem={{
                        imageUrl:
                          entry.imageUrl ||
                          (entry.iconNode ? "" : imageUrl),
                        iconNode: entry.iconNode ?? iconNode,
                        color: entry.color ?? color,
                      }}
                      className={cn(
                        "size-12",
                        !unlocked && "opacity-50 grayscale",
                      )}
                    />

                    <div className="grid min-w-0 flex-1 gap-1">
                      <span className="text-sm font-medium">
                        Nível {index + 1}
                      </span>

                      <span className="text-xs text-muted">
                        {entry.description}
                      </span>
                    </div>

                    {unlocked ? (
                      <Check
                        className="size-4 shrink-0 text-tertiary"
                        aria-label="Conquistado"
                      />
                    ) : (
                      <Lock
                        className="size-4 shrink-0 text-muted"
                        aria-label="Bloqueado"
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
