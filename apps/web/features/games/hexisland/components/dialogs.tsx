"use client";
import { useState } from "react";
import { RESOURCES, emptyResources, tradeRatio, type GameView, type Resource, type Resources } from "@croebet/shared/hexisland";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ResourceIcon, useSkin } from "../skins/svg";
import { meOf } from "../ui/interaction";
import { ResourceStepper, sumResources } from "../ui/resource-stepper";

const noop = () => {};

/** Descarte obrigatório depois de um 7. Não pode ser dispensado. */
export function DiscardDialog({ view, need, busy, onSubmit }: { view: GameView; need: number; busy: boolean; onSubmit: (r: Resources) => void }) {
  const [sel, setSel] = useState<Resources>(emptyResources());
  const skin = useSkin();
  const hand = meOf(view)?.resources ?? null;
  const total = sumResources(sel);
  return (
    <Dialog open onOpenChange={noop}>
      <DialogContent showCloseButton={false}>
        <div className="mb-4 grid gap-1.5">
          <DialogTitle>Descartar {need} cartas</DialogTitle>
          <DialogDescription>Saiu um 7 e você tem mais de 7 cartas. Escolha as {need} que vão para o banco.</DialogDescription>
        </div>
        {hand && <section aria-label="Recursos disponíveis" className="mb-4 rounded-xl bg-contrast/5 p-2">
          <h3 className="mb-2 text-xs font-semibold">Sua mão antes do descarte</h3>
          <ul className="grid grid-cols-5 gap-1">
            {RESOURCES.map(resource => (
              <li key={resource} className="flex min-w-0 flex-col items-center rounded-lg bg-surface py-1.5">
                <ResourceIcon resource={resource} size={22} />
                <span className="text-muted text-[10px]">{skin.resources[resource].label}</span>
                <span className="font-semibold tabular-nums">{hand[resource]}</span>
              </li>
            ))}
          </ul>
        </section>}
        <ResourceStepper label="Cartas a descartar" value={sel} onChange={setSel} max={hand} />
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <span className="text-muted mr-auto self-center text-sm tabular-nums">{total} / {need}</span>
          <Button disabled={busy || total !== need} onClick={() => onSubmit(sel)}>Descartar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function StealDialog({ view, candidates, busy, onPick }: { view: GameView; candidates: string[]; busy: boolean; onPick: (id: string) => void }) {
  const skin = useSkin();
  return (
    <Dialog open onOpenChange={noop}>
      <DialogContent showCloseButton={false}>
        <div className="mb-4 grid gap-1.5">
          <DialogTitle>Roubar de quem?</DialogTitle>
          <DialogDescription>Você recebe uma carta aleatória do jogador escolhido.</DialogDescription>
        </div>
        <div className="grid gap-2">
          {candidates.map((id) => {
            const i = view.players.findIndex((p) => p.id === id);
            const p = view.players[i]!;
            const c = skin.playerColors[i % skin.playerColors.length]!;
            return (
              <Button key={id} disabled={busy} variant="outline" className="justify-start gap-3" onClick={() => onPick(id)}>
                <span className="size-5 rounded-full border-2" style={{ background: c.fill, borderColor: c.stroke }} />
                {p.name}<span className="text-muted ml-auto text-xs">{p.resourceCount} cartas</span>
              </Button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function TradeDialog({ view, onClose, onSubmit }: {
  view: GameView; onClose: () => void; onSubmit: (give: Resources, want: Resources, to?: string[]) => void;
}) {
  const others = view.players.filter((p) => p.id !== view.viewer);
  const [give, setGive] = useState<Resources>(emptyResources());
  const [want, setWant] = useState<Resources>(emptyResources());
  const [to, setTo] = useState<Set<string>>(new Set(others.map((p) => p.id)));
  const overlap = RESOURCES.some((r) => give[r] > 0 && want[r] > 0);
  const ok = sumResources(give) > 0 && sumResources(want) > 0 && !overlap && to.size > 0;
  const toggle = (id: string) => setTo((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <div className="mb-4 grid gap-1.5">
          <DialogTitle>Propor troca</DialogTitle>
          <DialogDescription>Quem aceitar entra na disputa; você escolhe com quem fechar.</DialogDescription>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-semibold">Você oferece</h3><ResourceStepper label="Você oferece" value={give} onChange={setGive} max={meOf(view)?.resources ?? null} /></div>
          <div><h3 className="mb-2 text-sm font-semibold">Você quer</h3><ResourceStepper label="Você quer" value={want} onChange={setWant} /></div>
        </div>
        {overlap && <p className="mt-3 text-sm text-red-500">Não dá para oferecer e pedir o mesmo recurso.</p>}
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Para quem">
          {others.map((p) => (
            <Button key={p.id} size="sm" variant={to.has(p.id) ? "default" : "outline"} onClick={() => toggle(p.id)} aria-pressed={to.has(p.id)}>{p.name}</Button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={!ok} onClick={() => onSubmit(give, want, to.size === others.length ? undefined : [...to])}>Enviar proposta</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ResourcePick({ value, onChange, disabled, label }: { value: Resource | null; onChange: (r: Resource) => void; disabled?: (r: Resource) => boolean; label: string }) {
  const skin = useSkin();
  return (
    <div role="group" aria-label={label} className="grid grid-cols-5 gap-2">
      {RESOURCES.map((r) => (
        <Button
          key={r} type="button" variant={value === r ? "secondary" : "outline"} aria-pressed={value === r} disabled={disabled?.(r)} onClick={() => onChange(r)}
          className={cn("h-auto min-w-0 flex-col gap-1 whitespace-normal px-1 py-2 text-[11px]", value === r ? "border-amber-500 bg-amber-500/10 ring-2 ring-amber-400" : "hover:bg-contrast/6")}
        >
          <ResourceIcon resource={r} size={28} />{skin.resources[r].label}
        </Button>
      ))}
    </div>
  );
}

export function BankTradeDialog({ view, onClose, onSubmit }: { view: GameView; onClose: () => void; onSubmit: (give: Resource, receive: Resource) => void }) {
  const skin = useSkin();
  const have = meOf(view)?.resources;
  const [give, setGive] = useState<Resource | null>(null);
  const [receive, setReceive] = useState<Resource | null>(null);
  if (!have || view.viewer === null) return null;
  const viewer = view.viewer;
  const ratio = give ? tradeRatio(view, viewer, give) : null;
  const ok = !!give && !!receive && give !== receive && have[give] >= ratio! && view.bank[receive] > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <div className="mb-4 grid gap-1.5">
          <DialogTitle>Trocar com o banco</DialogTitle>
          <DialogDescription>A taxa depende dos seus portos: 4:1, 3:1 ou 2:1.</DialogDescription>
        </div>
        <h3 className="mb-2 text-sm font-semibold">Entregar</h3>
        <ResourcePick label="Entregar" value={give} onChange={setGive} disabled={(r) => have[r] < tradeRatio(view, viewer, r)} />
        <h3 className="mb-2 mt-4 text-sm font-semibold">Receber 1</h3>
        <ResourcePick label="Receber" value={receive} onChange={setReceive} disabled={(r) => view.bank[r] === 0 || r === give} />
        {give && receive && <p className="mt-3 text-sm" data-testid="bank-summary">Entregar {ratio} {skin.resources[give].label.toLowerCase()} → receber 1 {skin.resources[receive].label.toLowerCase()}</p>}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={!ok} onClick={() => onSubmit(give!, receive!)}>Trocar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Invenção (2 recursos) e Monopólio (1 recurso). */
export function PickResourceDialog({ title, description, count, onClose, onSubmit, disabled }: {
  title: string; description: string; count: 1 | 2; onClose: () => void; onSubmit: (picks: Resource[]) => void; disabled?: (r: Resource) => boolean;
}) {
  const skin = useSkin();
  const [picks, setPicks] = useState<Resource[]>([]);
  const add = (r: Resource) => setPicks((p) => (count === 1 ? [r] : p.length >= 2 ? [p[1]!, r] : [...p, r]));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <div className="mb-4 grid gap-1.5"><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></div>
        <ResourcePick label={title} value={picks[picks.length - 1] ?? null} onChange={add} disabled={disabled} />
        <p className="text-muted mt-3 text-sm" data-testid="picks">{picks.length ? picks.map((r) => skin.resources[r].label).join(" + ") : "Nada escolhido"}</p>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={picks.length !== count} onClick={() => onSubmit(picks)}>Confirmar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
