"use client";
import { Minus, Plus } from "lucide-react";
import { RESOURCES, type Resources } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { ResourceIcon, useSkin } from "../skins/svg";

interface Props {
  value: Resources;
  onChange: (v: Resources) => void;
  /** Limite por recurso (ex.: o que o jogador tem). Sem limite quando omitido. */
  max?: Partial<Resources> | null;
  label: string;
}

export function ResourceStepper({ value, onChange, max, label }: Props) {
  const skin = useSkin();
  const set = (r: keyof Resources, d: number) => onChange({ ...value, [r]: Math.max(0, value[r] + d) });
  return (
    <div role="group" aria-label={label} className="grid gap-1.5">
      {RESOURCES.map((r) => {
        const cap = max ? (max[r] ?? 0) : 99;
        return (
          <div key={r} className="flex items-center gap-2">
            <ResourceIcon resource={r} size={22} />
            <span className="w-16 text-sm">{skin.resources[r].label}</span>
            <Button type="button" variant="outline" size="icon" className="size-7" aria-label={`menos ${skin.resources[r].label}`} disabled={value[r] <= 0} onClick={() => set(r, -1)}><Minus className="size-3.5" /></Button>
            <span className="w-6 text-center text-sm font-semibold tabular-nums" data-testid={`step-${r}`}>{value[r]}</span>
            <Button type="button" variant="outline" size="icon" className="size-7" aria-label={`mais ${skin.resources[r].label}`} disabled={value[r] >= cap} onClick={() => set(r, 1)}><Plus className="size-3.5" /></Button>
          </div>
        );
      })}
    </div>
  );
}
export const sumResources = (r: Resources) => RESOURCES.reduce((n, k) => n + r[k], 0);
