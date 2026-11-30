"use client";

import { useState } from "react";
import { toast } from "sonner";
import { commandResultSchema, showcaseSchema, type EmblemCollectionData, type EarnedEmblem } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReactElement } from "react";
import { managementRequest } from "@/features/admin/management-api";
import { EmblemArt, EmblemDetails } from "./emblem-art";

export function EmblemCollection({ data }: { data: EmblemCollectionData }) {
  const [items, setItems] = useState(data.items);
  const [selected, setSelected] = useState(data.showcase);
  const [saved, setSaved] = useState(data.showcase);
  const [busy, setBusy] = useState(false);
  const dirty = selected.join() !== saved.join();
  const newItems = items.filter(item => item.isNew);

  function move(index: number, offset: number) {
    const next = [...selected];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setSelected(next);
  }

  async function save() {
    setBusy(true);
    try {
      const result = await managementRequest("/me/emblems/showcase", showcaseSchema, "PATCH", { ids: selected });
      setSaved(result.ids);
      toast.success("Destaques do perfil salvos.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar os destaques.");
    } finally { setBusy(false); }
  }

  async function markSeen() {
    const through = newItems.reduce((latest, item) => item.earnedAt > latest ? item.earnedAt : latest, "");
    if (!through) return;
    setBusy(true);
    try {
      await managementRequest("/me/emblems/seen", commandResultSchema, "PATCH", { through });
      setItems(current => current.map(item => item.earnedAt <= through ? { ...item, isNew: false } : item));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível marcar os emblemas como vistos.");
    } finally { setBusy(false); }
  }

  function toggle(emblem: EarnedEmblem) {
    if (selected.includes(emblem.id)) {
      setSelected(ids => ids.filter(id => id !== emblem.id));
    } else if (selected.length < 5) {
      setSelected(ids => [...ids, emblem.id]);
    } else {
      toast.info("Você pode destacar até cinco emblemas.");
    }
  }

  return <Card className="grid gap-4 p-4 sm:p-4">
    <div className="grid gap-2">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Destaques do perfil <span className="ml-1 text-xs tabular-nums text-muted">{selected.length}/5</span></h3>
        {dirty && <Button size="sm" disabled={busy} onClick={() => void save()}>Salvar destaques</Button>}
      </div>
      {selected.length > 0 ? <ol aria-label="Destaques do perfil" className="flex flex-wrap gap-2">
        {selected.map((id, index) => {
          const emblem = items.find(item => item.id === id);
          if (!emblem) return null;
          return <li key={id}>
            <DropdownMenu>
              <EmblemTooltip emblem={emblem}>
                <DropdownMenuTrigger asChild>
                  <Button size={null} variant="flat" className="rounded-panel" aria-label={emblem.name} disabled={busy}>
                    <EmblemArt emblem={emblem} className="size-10" />
                  </Button>
                </DropdownMenuTrigger>
              </EmblemTooltip>
              <DropdownMenuContent align="start">
                <DropdownMenuItem disabled={index === 0} onSelect={() => move(index, -1)}>Mover à esquerda</DropdownMenuItem>
                <DropdownMenuItem disabled={index === selected.length - 1} onSelect={() => move(index, 1)}>Mover à direita</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => toggle(emblem)}>Remover destaque</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>;
        })}
      </ol> : <p className="text-sm text-muted">Sem destaques.</p>}
    </div>
    <div className="grid gap-2 border-t border-contrast/6 pt-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Emblemas <span className="ml-1 text-xs tabular-nums text-muted">{items.length}</span></h3>
        {newItems.length > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void markSeen()}>Marcar como vistos</Button>}
      </div>
      {items.length > 0 ? <ul aria-label="Emblemas da coleção" className="flex flex-wrap gap-2">
        {items.map(emblem => <li key={emblem.id}>
          <EmblemTooltip emblem={emblem}>
            <Button size={null} variant="flat" className="relative rounded-panel aria-pressed:border-foreground/40"
              aria-label={`Destacar ${emblem.name}`} aria-pressed={selected.includes(emblem.id)} disabled={busy} onClick={() => toggle(emblem)}>
              <EmblemArt emblem={emblem} className="size-10" />
              {emblem.isNew && <span className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-foreground" aria-hidden="true" />}
            </Button>
          </EmblemTooltip>
        </li>)}
      </ul> : <p className="text-sm text-muted">Coleção vazia.</p>}
    </div>
  </Card>;
}

function EmblemTooltip({ emblem, children }: { emblem: EarnedEmblem; children: ReactElement }) {
  return <Tooltip>
    <TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent>
      <EmblemDetails emblem={emblem} />
      {emblem.isNew && <p className="mt-1 text-muted">Novo</p>}
    </TooltipContent>
  </Tooltip>;
}
