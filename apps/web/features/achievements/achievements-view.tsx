import type { CSSProperties } from "react";
import { achievementMetrics, type Achievements } from "@croebet/shared";
import { Award, Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { EmblemArt } from "./emblem-art";

const format = new Intl.NumberFormat("pt-BR");

export function AchievementsView({ data }: { data: Achievements }) {
  const total = data.items.reduce((sum, group) => sum + group.levels.length, 0);
  const unlocked = data.items.reduce((sum, group) => sum + group.levels.filter(level => level.unlockedAt).length, 0);

  return <>
    <h1 className="sr-only">Conquistas</h1>
    <p className="flex items-center gap-2 text-sm text-muted">
      <Award className="size-4 text-brand" aria-hidden="true" />
      <span>Conquistas liberadas</span>
      <span className="font-semibold tabular-nums text-foreground">{unlocked} / {total}</span>
    </p>
    <ul className="mt-4 grid gap-3">
      {data.items.map(({ id, name, iconNode, imageUrl, color, current, metric, levels }) => {
        const latest = levels.findLastIndex(item => item.unlockedAt);
        const level = latest + 1;
        const displayColor = levels[latest]?.color ?? color;
        const image = imageUrl || levels.find(item => item.imageUrl)?.imageUrl || "";
        const completed = levels.every(item => item.unlockedAt);
        const milestone = levels.find(item => !item.unlockedAt) ?? levels.at(-1);
        if (!milestone) return null;
        const progress = completed ? milestone.target : Math.min(current, milestone.target);

        return <Card asChild key={id}>
          <li className="flex min-w-0 items-start gap-4 p-4 sm:p-4" style={{ "--achievement-color": displayColor ?? "var(--color-brand)" } as CSSProperties}>
            <EmblemArt emblem={{ imageUrl: image, iconNode, color: displayColor, level: level || null }} className="size-14" imageLabel={`Emblema de ${name}`} />
            <div className="grid min-w-0 flex-1 gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold">{name}</h2>
                <span className="text-xs text-muted">{level ? `Nível ${level}` : "Em progresso"}</span>
                {completed && <Check className="size-4 text-[var(--achievement-color)]" aria-label="Concluída" />}
              </div>
              <p className="text-sm text-muted">{milestone.description}</p>
              <div className="flex w-full items-center gap-3">
                <div
                  role="progressbar"
                  aria-label={name}
                  aria-valuemin={0}
                  aria-valuemax={milestone.target}
                  aria-valuenow={progress}
                  aria-valuetext={`${format.format(progress)} de ${format.format(milestone.target)} ${achievementMetrics[metric].unit}. Nível ${level} de ${levels.length}.`}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-contrast/6"
                >
                  <div className="h-full rounded-full bg-[var(--achievement-color)]" style={{ width: `${(progress / milestone.target) * 100}%` }} />
                </div>
                <span className="shrink-0 text-xs text-muted tabular-nums">{format.format(progress)} / {format.format(milestone.target)}</span>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted">Ver níveis</summary>
                <ol className="mt-2 space-y-2">
                  {levels.map((item, index) => <li key={item.id} className="flex items-center gap-2">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color ?? color ?? "var(--color-brand)" }} />
                    <span>Nível {index + 1} · {item.description}</span>
                    {item.unlockedAt && <Check className="size-4 shrink-0 text-muted" aria-label="Conquistado" />}
                  </li>)}
                </ol>
              </details>
            </div>
          </li>
        </Card>;
      })}
    </ul>
    {!data.items.length && <EmptyState title="Nenhuma conquista publicada." />}
  </>;
}
