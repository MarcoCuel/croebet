"use client";
import { RESOURCES, type GameView, type Resources } from "@croebet/shared/hexisland";
import { ArrowRight, Check, Hourglass, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResourceIcon } from "../skins/svg";
import { meOf } from "../ui/interaction";

function Bundle({ r }: { r: Resources }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {RESOURCES.filter((k) => r[k] > 0).map((k) => <span key={k} className="inline-flex items-center gap-0.5 font-semibold"><ResourceIcon resource={k} size={18} />×{r[k]}</span>)}
    </span>
  );
}

/** A oferta de troca em aberto, do ponto de vista de quem propôs, de quem recebeu e de quem não participa. */
export function TradeOffer({ view, busy, onRespond, onConfirm, onCancel }: {
  view: GameView;
  busy: boolean;
  onRespond: (accept: boolean) => void;
  onConfirm: (withId: string) => void;
  onCancel: () => void;
}) {
  const t = view.trade;
  if (!t) return null;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? "?";
  const mine = t.from === view.viewer;
  const targeted = view.viewer !== null && t.to.includes(view.viewer);
  const have = meOf(view)?.resources ?? null;
  const canAccept = !!have && RESOURCES.every((r) => have[r] >= t.want[r]);
  const mineResp = view.viewer === null ? undefined : t.responses[view.viewer];
  return (
    <section aria-label="Troca em aberto" className="rounded-xl border border-amber-400/60 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
      <div className="mb-2 font-semibold">{mine ? "Sua proposta" : `${name(t.from)} propõe`}</div>
      <div className="flex flex-wrap items-center gap-2">
        <Bundle r={t.give} /><ArrowRight className="size-4" /><Bundle r={t.want} />
      </div>
      <p className="text-muted mt-1 text-xs">{mine ? "Você entrega a 1ª parte e recebe a 2ª." : "Você recebe a 1ª parte e entrega a 2ª."}</p>

      {mine ? (
        <div className="mt-3 grid gap-1.5">
          {t.to.map((id) => {
            const r = t.responses[id];
            return (
              <div key={id} className="flex items-center gap-2">
                <span className="flex-1">{name(id)}</span>
                {!r && <span className="text-muted inline-flex items-center gap-1 text-xs"><Hourglass className="size-3" />aguardando</span>}
                {r === "reject" && <span className="inline-flex items-center gap-1 text-xs text-red-600"><X className="size-3" />recusou</span>}
                {r === "accept" && <Button size="sm" disabled={busy} onClick={() => onConfirm(id)}><Check className="size-3.5" />Fechar com {name(id)}</Button>}
              </div>
            );
          })}
          <Button disabled={busy} size="sm" variant="ghost" className="mt-1 justify-self-end" onClick={onCancel}>Cancelar proposta</Button>
        </div>
      ) : targeted ? (
        <div className="mt-3 flex items-center gap-2">
          {mineResp ? (
            <span className="text-muted text-xs">{mineResp === "accept" ? "Você aceitou. Aguardando " + name(t.from) + "." : "Você recusou."}</span>
          ) : (
            <>
              <Button size="sm" disabled={busy || !canAccept} onClick={() => onRespond(true)} title={canAccept ? undefined : "Você não tem esses recursos"}>Aceitar</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onRespond(false)}>Recusar</Button>
            </>
          )}
        </div>
      ) : (
        <p className="text-muted mt-2 text-xs">Não é com você.</p>
      )}
    </section>
  );
}
