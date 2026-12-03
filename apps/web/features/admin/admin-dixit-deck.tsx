"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { dixitDeckEditorSchema, dixitMaxCards, dixitMinimumCards, type MediaItem } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { MediaBrowser, MediaPreview } from "@/features/media/media-browser";
import { managementRequest } from "./management-api";

export type DixitDeckEditor = ReturnType<typeof dixitDeckEditorSchema.parse>;

export function AdminDixitDeck({ gameId, initial }: { gameId: string; initial: DixitDeckEditor }) {
  const [deck, setDeck] = useState(initial);
  const [cards, setCards] = useState(initial.cards);
  const [picker, setPicker] = useState(false);
  const [pending, setPending] = useState<"save" | "publish" | null>(null);
  const changed = JSON.stringify(cards) !== JSON.stringify(deck.cards);
  const supported = [3, 4, 5, 6].filter(players => cards.length >= dixitMinimumCards(players));
  const canPublish = supported.length > 0 && (changed || deck.revision !== deck.publishedRevision || deck.publishedVersion === 0);
  const add = (media: MediaItem[]) => {
    const seen = new Set(cards.map(card => card.mediaId));
    const next = media.filter(item => !seen.has(item.id));
    if (cards.length + next.length > dixitMaxCards) {
      toast.error(`O baralho aceita até ${dixitMaxCards} cartas.`);
      return;
    }
    setCards([...cards, ...next.map(item => ({
      mediaId: item.id, alt: item.description.slice(0, 240), name: item.name, width: item.width, height: item.height,
    }))]);
    setPicker(false);
  };

  async function save(publish: boolean) {
    setPending(publish ? "publish" : "save");
    try {
      const result = await managementRequest(`/admin/games/${gameId}/dixit-deck`, dixitDeckEditorSchema, "PUT", {
        revision: deck.revision, publish, cards: cards.map(({ mediaId, alt }) => ({ mediaId, alt })),
      });
      setDeck(result);
      setCards(result.cards);
      toast.success(publish ? "Baralho publicado." : "Rascunho salvo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o baralho.");
    } finally {
      setPending(null);
    }
  }

  return <Card className="grid gap-5" aria-labelledby="dixit-deck-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="dixit-deck-heading" className="font-semibold">Baralho</h2>
        <p className="mt-1 text-sm text-muted">
          {deck.publishedVersion ? `Versão ${deck.publishedVersion} publicada · ${deck.publishedCount} cartas` : "Nenhuma versão publicada"}
        </p>
      </div>
      <Button type="button" variant="outline" disabled={!!pending} onClick={() => setPicker(true)}>
        <Plus className="size-4" aria-hidden="true" />Adicionar cartas
      </Button>
    </div>
    <p className="text-sm text-muted" aria-live="polite">
      {cards.length} cartas no rascunho · {supported.length
        ? `Mesas de ${supported.join(", ")} pessoas`
        : `Faltam ${dixitMinimumCards(3) - cards.length} para uma mesa de 3 pessoas`}
    </p>
    {cards.length > 0 && <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-3">
      {cards.map(card => <li key={card.mediaId} className="relative grid min-w-0 content-start gap-2">
        <MediaPreview url={`/api/v1/media/${card.mediaId}.webp`} name={card.name} className="aspect-2/3 w-full" />
        <Button type="button" variant="secondary" size="icon" className="absolute top-1 right-1 size-7" disabled={!!pending}
          aria-label={`Remover ${card.name}`} onClick={() => setCards(cards.filter(item => item.mediaId !== card.mediaId))}>
          <X className="size-4" aria-hidden="true" />
        </Button>
        {card.width * 3 !== card.height * 2 && <p className="text-xs text-muted">{card.width} × {card.height} · recomendado 2:3</p>}
        <Input aria-label={`Descrição da carta ${card.name}`} title={card.name} placeholder="Descreva a cena"
          maxLength={240} value={card.alt} disabled={!!pending} onChange={event =>
            setCards(cards.map(item => item.mediaId === card.mediaId ? { ...item, alt: event.target.value } : item))} />
      </li>)}
    </ul>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" disabled={!!pending || !changed} loading={pending === "save"} onClick={() => void save(false)}>Salvar rascunho</Button>
      <Button type="button" disabled={!!pending || !canPublish} loading={pending === "publish"} onClick={() => void save(true)}>Publicar baralho</Button>
    </div>
    <Dialog open={picker} onOpenChange={setPicker}>
      <DialogContent aria-describedby={undefined} className="flex h-[min(44rem,85dvh)] w-[min(64rem,calc(100%-2rem))] flex-col overflow-hidden" data-lenis-prevent>
        <DialogTitle>Selecionar cartas</DialogTitle>
        {picker && <div className="mt-5 min-h-0 flex-1"><MediaBrowser onSelectMany={add} /></div>}
      </DialogContent>
    </Dialog>
  </Card>;
}
