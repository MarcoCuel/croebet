"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Star } from "lucide-react";
import { toast } from "sonner";
import { commandResultSchema, showcaseSchema, type EmblemCollectionData } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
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

  if (!items.length) return <EmptyState title="Sua coleção ainda está vazia." description="Seus emblemas aparecem aqui quando você os ganha." />;
  return <div className="grid gap-4">
    <Card className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Destaques do perfil <span className="text-sm font-normal text-muted">{selected.length}/5</span></h2>
        <Button size="sm" disabled={busy || !dirty} onClick={() => void save()}>Salvar destaques</Button></div>
      {selected.length ? <ol className="divide-y divide-contrast/6">
        {selected.map((id, index) => {
          const emblem = items.find(item => item.id === id);
          if (!emblem) return null;
          return <li key={id} className="flex items-center gap-3 py-2">
            <EmblemArt emblem={emblem} className="size-8" />
            <span className="min-w-0 flex-1 text-sm">{emblem.name}</span>
            <Button variant="ghost" size="icon-sm" aria-label={`Subir ${emblem.name}`} disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp className="size-4" /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Descer ${emblem.name}`} disabled={busy || index === selected.length - 1} onClick={() => move(index, 1)}><ArrowDown className="size-4" /></Button>
          </li>;
        })}
      </ol> : <p className="text-sm text-muted">Escolha na coleção os emblemas que quer mostrar.</p>}
    </Card>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-semibold">Minha coleção</h2>
      {newItems.length > 0 && <Button variant="secondary" size="sm" disabled={busy} onClick={() => void markSeen()}>Marcar como vistos</Button>}
    </div>
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(emblem => {
        const featured = selected.includes(emblem.id);
        return <li key={emblem.id}><Card className="flex h-full items-start gap-3 p-4 sm:p-4">
          <EmblemArt emblem={emblem} />
          <div className="min-w-0 flex-1"><EmblemDetails emblem={emblem} />{emblem.isNew && <Badge variant="secondary" className="mt-1">Novo</Badge>}</div>
          <Button variant="ghost" size="icon-sm" aria-label={`Destacar ${emblem.name}`} aria-pressed={featured}
            disabled={busy || (!featured && selected.length === 5)}
            onClick={() => setSelected(ids => featured ? ids.filter(id => id !== emblem.id) : [...ids, emblem.id])}>
            <Star aria-hidden="true" className={featured ? "size-4 fill-current text-brand" : "size-4"} />
          </Button>
        </Card></li>;
      })}
    </ul>
  </div>;
}

