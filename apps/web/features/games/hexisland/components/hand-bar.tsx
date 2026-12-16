"use client";
import { RESOURCES, type GameView } from "@croebet/shared/hexisland";
import { ResourceIcon, useSkin } from "../skins/svg";
import { meOf } from "../ui/interaction";

export function HandBar({ view }: { view: GameView }) {
  const skin = useSkin();
  const me = meOf(view);
  return (
    <div data-hand-target={view.viewer} className="grid grid-cols-5 gap-2" aria-label="Sua mão">
      {RESOURCES.map((r) => (
        <div key={r} className="flex flex-col items-center rounded-xl border bg-surface px-2 py-1.5" style={{ borderBottomColor: skin.resources[r].color, borderBottomWidth: 4 }}>
          <ResourceIcon resource={r} size={28} />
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
    <div className="rounded-xl border bg-surface p-2.5">
      <div className="text-muted mb-1.5 text-xs font-semibold uppercase tracking-wide">Banco</div>
      <div data-bank-target className="flex flex-wrap gap-x-3 gap-y-1">
        {RESOURCES.map((r) => (
          <span key={r} className="inline-flex items-center gap-1 text-sm tabular-nums" title={skin.resources[r].label}>
            <ResourceIcon resource={r} size={16} />{view.bank[r]}
          </span>
        ))}
      </div>
      <div data-deck-target className="text-muted mt-1.5 text-xs">Cartas de desenvolvimento no baralho: <b className="text-foreground">{view.devDeckCount}</b></div>
    </div>
  );
}
