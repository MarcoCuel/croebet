"use client";
import { Card } from "@/components/ui/card";
import { RESOURCES, type GameView } from "@croebet/shared/hexisland";
import { ResourceIcon, useSkin } from "../skins/svg";
import { meOf } from "../ui/interaction";

export function HandBar({ view }: { view: GameView }) {
  const skin = useSkin();
  const me = meOf(view);
  return (
    <div data-hand-target={view.viewer} className="grid h-17 grid-cols-5 gap-1.5" aria-label="Sua mão">
      {RESOURCES.map((r) => (
        <div key={r} className="flex flex-col items-center justify-center rounded-xl border border-contrast/10 bg-surface px-1" style={{ borderBottomColor: skin.resources[r].color, borderBottomWidth: 4 }}>
          <ResourceIcon resource={r} size={22} />
          <span className="text-xl font-bold tabular-nums leading-tight" data-testid={`hand-${r}`}>{me?.resources?.[r] ?? 0}</span>
          <span className="text-muted text-[11px]">{skin.resources[r].label}</span>
        </div>
      ))}
    </div>
  );
}

export function BankPanel({ view }: { view: GameView }) {
  const skin = useSkin();
  return (
    <Card aria-label="Banco de recursos" className="grid gap-2 p-3">
      <h2 className="text-xs font-medium text-muted">Banco</h2>
      <ul data-bank-target className="grid grid-cols-3 gap-1.5">
        {RESOURCES.map(resource => (
          <li key={resource} className="flex items-center justify-center gap-1 rounded-md bg-contrast/5 px-1.5 py-1 text-sm tabular-nums">
            <ResourceIcon resource={resource} size={16} />
            <span className="sr-only">{skin.resources[resource].label}: </span>{view.bank[resource]}
          </li>
        ))}
      </ul>
      <p data-deck-target className="flex items-baseline justify-between gap-2 text-xs text-muted">
        No baralho <strong className="text-sm font-semibold tabular-nums text-foreground">{view.devDeckCount}</strong>
      </p>
    </Card>
  );
}
