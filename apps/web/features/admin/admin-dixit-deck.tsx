"use client";

import { useState } from "react";
import { ImageOff, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { dixitDeckEditorSchema, dixitMaxCards, dixitMinimumCards, type MediaItem } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MediaBrowser, MediaPreview } from "@/features/media/media-browser";
import { managementRequest } from "./management-api";

export type DixitDeckEditor = ReturnType<typeof dixitDeckEditorSchema.parse>;

function cardFromMedia(item: MediaItem): DixitDeckEditor["cards"][number] {
  return {
    mediaId: item.id, alt: item.description.slice(0, 240), name: item.name, width: item.width, height: item.height, available: true,
  };
}

function maxPlayers(count: number) {
  return [6, 5, 4, 3].find(players => count >= dixitMinimumCards(players));
}

export function AdminDixitDeck({ gameId, initial }: { gameId: string; initial: DixitDeckEditor }) {
  const [deck, setDeck] = useState(initial);
  const [cards, setCards] = useState(initial.cards);
  const [replacements, setReplacements] = useState<{ previousId: string; mediaId: string }[]>([]);
  const [picker, setPicker] = useState<{ type: "add" } | { type: "replace"; mediaId: string } | null>(null);
  const [pending, setPending] = useState(false);
  const changed = JSON.stringify(cards) !== JSON.stringify(deck.cards);
  const savedDraft = deck.revision !== deck.publishedRevision;
  const missing = cards.filter(card => !card.available).length;
  const available = cards.length - missing;
  const activeMax = maxPlayers(deck.publishedCount);
  const nextMax = maxPlayers(available);
  const needed = dixitMinimumCards(3) - available;
  const canSave = !missing && !!nextMax && (changed || savedDraft || deck.publishedVersion === 0);
  const add = (media: MediaItem[]) => {
    const seen = new Set(cards.map(card => card.mediaId));
    const next = media.filter(item => !seen.has(item.id));
    if (cards.length + next.length > dixitMaxCards) {
      toast.error(`O baralho aceita até ${dixitMaxCards} cartas.`);
      return;
    }
    setCards([...cards, ...next.map(cardFromMedia)]);
    setPicker(null);
  };

  function replace(mediaId: string, item: MediaItem) {
    if (cards.some(card => card.mediaId === item.id)) {
      toast.error("Esta imagem já está no baralho.");
      return;
    }
    setCards(cards.map(card => card.mediaId === mediaId ? cardFromMedia(item) : card));
    setReplacements(current => {
      const previous = current.find(replacement => replacement.mediaId === mediaId);
      if (previous) return current.map(replacement => replacement === previous ? { ...replacement, mediaId: item.id } : replacement);
      if (!deck.cards.some(card => card.mediaId === mediaId)) return current;
      return [...current, { previousId: mediaId, mediaId: item.id }];
    });
    setPicker(null);
  }

  function remove(mediaId: string) {
    setCards(current => current.filter(card => card.mediaId !== mediaId));
    setReplacements(current => current.filter(replacement => replacement.mediaId !== mediaId));
  }

  function markImagesDeleted(ids: string[]) {
    setDeck(current => ({ ...current, cards: current.cards.map(card => ids.includes(card.mediaId) ? { ...card, available: false } : card) }));
    setCards(current => current.map(card => ids.includes(card.mediaId) ? { ...card, available: false } : card));
  }

  async function save() {
    setPending(true);
    try {
      const result = await managementRequest(`/admin/games/${gameId}/dixit-deck`, dixitDeckEditorSchema, "PUT", {
        revision: deck.revision, publish: true, cards: cards.map(({ mediaId, alt }) => ({ mediaId, alt })), replacements,
      });
      setDeck(result);
      setCards(result.cards);
      setReplacements([]);
      toast.success("Baralho salvo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o baralho.");
    } finally {
      setPending(false);
    }
  }

  return <Card className="grid gap-5" role="region" aria-labelledby="dixit-deck-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="dixit-deck-heading" className="font-semibold">Baralho</h2>
        <p className="mt-1 text-sm text-muted">
          {deck.publishedVersion ? `${deck.publishedCount} cartas em uso${activeMax === 3 ? " · Mesas de 3 pessoas" : activeMax ? ` · Mesas de 3 a ${activeMax} pessoas` : ""}` : "Nenhum baralho em uso"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={() => setPicker({ type: "add" })}>
          <Plus className="size-4" aria-hidden="true" />Adicionar cartas
        </Button>
        <Button type="button" disabled={pending || !canSave} loading={pending} onClick={() => void save()}>Salvar baralho</Button>
      </div>
    </div>
    <div className="grid gap-1 text-sm text-muted empty:hidden" aria-live="polite">
      {changed && <p>Alterações não salvas · {available} cartas disponíveis</p>}
      {!changed && savedDraft && <p>Edição pendente · {available} cartas disponíveis</p>}
      {missing > 0 && <p>Substitua ou remova {missing === 1 ? "a carta com imagem excluída" : `as ${missing} cartas com imagens excluídas`} para salvar o baralho.</p>}
      {missing === 0 && !nextMax && <p>Adicione mais {needed} {needed === 1 ? "carta" : "cartas"} para salvar.</p>}
      {replacements.length > 0 && <p>Ao salvar, as imagens substituídas também serão corrigidas em partidas em andamento e replays.</p>}
      {canSave && nextMax !== activeMax && <p>Após salvar, novas mesas terão {nextMax === 3 ? "3 pessoas" : `de 3 a ${nextMax} pessoas`}.</p>}
    </div>
    {cards.length > 0 && <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-3">
      {cards.map(card => <li key={card.mediaId} className="relative grid min-w-0 content-start gap-2">
        {card.available ? <>
          <MediaPreview url={`/api/v1/media/${card.mediaId}.webp`} name={card.name} className="aspect-2/3 w-full" />
          <Button type="button" variant="secondary" size="icon" className="absolute top-1 right-1 size-7" disabled={pending}
            aria-label={`Remover ${card.name}`} onClick={() => remove(card.mediaId)}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </> : <div className="flex aspect-2/3 min-h-40 flex-col items-center justify-center gap-2 rounded-panel border border-dashed border-contrast/15 px-2 py-3 text-center">
          <ImageOff className="size-5 text-muted" aria-hidden="true" />
          <p className="text-sm font-medium">Imagem excluída</p>
          <p className="w-full truncate text-xs text-muted" title={card.name}>{card.name}</p>
          <Button type="button" variant="secondary" size="sm" className="px-1 text-xs" disabled={pending}
            onClick={() => setPicker({ type: "replace", mediaId: card.mediaId })}>Substituir imagem</Button>
          <Button type="button" variant="ghost" size="sm" disabled={pending}
            onClick={() => remove(card.mediaId)}>Remover carta</Button>
        </div>}
      </li>)}
    </ul>}
    <Dialog open={!!picker} onOpenChange={open => { if (!open) setPicker(null); }}>
      <DialogContent aria-describedby={undefined} className="flex h-[min(44rem,85dvh)] w-[min(64rem,calc(100%-2rem))] flex-col overflow-hidden" data-lenis-prevent>
        <DialogTitle>{picker?.type === "replace" ? "Substituir imagem da carta" : "Selecionar cartas"}</DialogTitle>
        {picker && <div className="mt-5 min-h-0 flex-1">
          {picker.type === "replace"
            ? <MediaBrowser onSelect={item => replace(picker.mediaId, item)} onDelete={markImagesDeleted} />
            : <MediaBrowser onSelectMany={add} onDelete={markImagesDeleted} />}
        </div>}
      </DialogContent>
    </Dialog>
  </Card>;
}
