"use client";
import { Card } from "@/components/ui/card";
import { RESOURCES, type GameView } from "@croebet/shared/hexisland";
import { ResourceIcon, useSkin } from "../skins/svg";
import { meOf } from "../ui/interaction";

export function HandBar({ view }: { view: GameView }) {
  const skin = useSkin();
  const me = meOf(view);
  return (
    <div data-hand-target={view.viewer} className="flex justify-center items-center gap-2" aria-label="Sua mão">
      {RESOURCES.map((r) => (
        <div key={r} className="flex items-center gap-4 justify-center rounded-2xl bg-surface py-2 px-4" style={{ borderBottomColor: skin.resources[r].color, borderBottomWidth: 4 }}>
          <ResourceIcon resource={r} size={40} />
          <span className="text-xl font-bold tabular-nums" data-testid={`hand-${r}`}>{me?.resources?.[r] ?? 0}</span>
        </div>
      ))}
    </div>
  );
}

export function BankPanel({ view }: { view: GameView }) {
  const skin = useSkin();
  return (
    <Card aria-label="Banco de recursos" className="grid gap-2">
      <h2 className="text-sm font-medium">Banco</h2>
      <ul data-bank-target className="grid grid-cols-3 gap-1">
        {RESOURCES.map(resource => (
          <li key={resource} className="flex items-center justify-center gap-2 rounded-md bg-contrast/6 p-2 text-sm font-semibold tabular-nums">
            <ResourceIcon resource={resource} size={20} />
            <span className="sr-only">{skin.resources[resource].label}: </span>{view.bank[resource]}
          </li>
        ))}
      </ul>
      <p data-deck-target className="flex items-baseline justify-between gap-2 text-sm text-muted">
        No baralho <strong className="text-sm font-semibold tabular-nums text-foreground">{view.devDeckCount}</strong>
      </p>
    </Card>
  );
}
