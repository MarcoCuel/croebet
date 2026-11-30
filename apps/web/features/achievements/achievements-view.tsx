import { achievementMetrics, type Achievements } from "@croebet/shared";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { EmblemArt } from "./emblem-art";

const format = new Intl.NumberFormat("pt-BR");

export function AchievementsView({ data }: { data: Achievements }) {
  if (!data.items.length) return <EmptyState title="Nenhuma conquista publicada." />;

  return <Card className="overflow-hidden p-0 sm:p-0">
    <ul className="divide-y divide-contrast/6">
      {data.items.map(({ id, name, iconNode, imageUrl, color, current, metric, levels }) => {
        const latest = levels.findLastIndex(item => item.unlockedAt);
        const level = latest + 1;
        const earned = levels[latest];
        const displayColor = earned?.color ?? color;
        const image = earned?.imageUrl || (earned?.iconNode ? "" : imageUrl);
        const completed = levels.every(item => item.unlockedAt);
        const milestone = levels.find(item => !item.unlockedAt) ?? levels.at(-1);
        if (!milestone) return null;
        const progress = completed ? milestone.target : Math.min(current, milestone.target);

        return <li key={id} className="flex min-w-0 items-start gap-3 p-4">
          <EmblemArt emblem={{ imageUrl: image, iconNode: earned?.iconNode ?? iconNode, color: displayColor, level: level || null }} className="size-16" imageLabel={`Emblema de ${name}`} />
          <div className="grid min-w-0 flex-1 gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 font-medium wrap-anywhere">{name}</h3>
              {level > 0 && <span className="text-xs text-muted">Nível {level}</span>}
              {completed && <Check className="size-4 text-muted" aria-label="Concluída" />}
            </div>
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
                <div className="h-full rounded-full bg-foreground/50" style={{ width: `${(progress / milestone.target) * 100}%` }} />
              </div>
              <span className="shrink-0 text-xs text-muted tabular-nums">{format.format(progress)} / {format.format(milestone.target)}</span>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Ver níveis</summary>
              <ol className="mt-2 space-y-2">
                {levels.map((item, index) => <li key={item.id} className="flex items-center gap-2">
                  <span>Nível {index + 1} · {item.description}</span>
                  {item.unlockedAt && <Check className="size-4 shrink-0 text-muted" aria-label="Conquistado" />}
                </li>)}
              </ol>
            </details>
          </div>
        </li>;
      })}
    </ul>
  </Card>;
}
