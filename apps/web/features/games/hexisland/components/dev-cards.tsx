"use client";
import type { DevCard, GameView } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { DevCardIcon, useSkin } from "../skins/svg";
import { meOf, type Capabilities } from "../ui/interaction";
import { Card } from "@/components/ui/card";

const ORDER: DevCard[] = ["knight", "roadBuilding", "yearOfPlenty", "monopoly", "victoryPoint"];

export function DevCardsPanel({ view, caps, onPlay }: { view: GameView; caps: Capabilities; onPlay: (c: DevCard) => void }) {
  const skin = useSkin();
  const me = meOf(view);
  const count = (list: DevCard[] | null, c: DevCard) => list?.filter((x) => x === c).length ?? 0;
  const rows = ORDER.map((c) => ({ c, ready: count(me?.devCards ?? null, c), fresh: count(me?.devCardsNew ?? null, c) })).filter((r) => r.ready + r.fresh > 0);
  return (
    <Card aria-label="Suas cartas">
      <h2 className="mb-2 flex items-center gap-1 text-sm font-semibold">Suas cartas</h2>
      {rows.length === 0 && <p className="text-muted text-sm">Nenhuma carta de desenvolvimento.</p>}
      <ul className="grid gap-2">
        {rows.map(({ c, ready, fresh }) => {
          return (
            <li key={c} className="flex items-start gap-2 text-sm" title={skin.devCards[c].hint}>
              <DevCardIcon card={c} className="mt-0.5 size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{skin.devCards[c].label}{ready + fresh > 1 && <span className="text-muted"> ×{ready + fresh}</span>}</div>
                <div className="text-muted text-xs">{c === "victoryPoint" ? "Oculta até o fim" : fresh > 0 && ready === 0 ? "Jogável no próximo turno" : skin.devCards[c].hint}</div>
              </div>
              {c !== "victoryPoint" && ready > 0 && <Button size="sm" variant="secondary" disabled={!caps.canPlayDev} onClick={() => onPlay(c)}>Jogar</Button>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
