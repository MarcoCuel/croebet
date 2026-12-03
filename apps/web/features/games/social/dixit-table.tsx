"use client";

import Image from "next/image";
import { Check, Expand, Layers3, Trophy } from "lucide-react";
import { useState, type CSSProperties, type FormEvent } from "react";
import { dixitTargetScore, type DixitTable as TableView, type SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionPlayer } from "../game-action-bar";
import type { GameTableProps } from "../game-module";
import { playerProfile } from "../player-name";

type HandCard = TableView["hand"][number];
type GalleryCard = TableView["gallery"][number];
type Props = {
  state: SocialView;
  table: TableView;
  participants: readonly { seat: number; username?: string; avatarUrl: string | null }[];
  ownSeat?: number;
  busy: boolean;
  play?: GameTableProps["play"];
};

function Artwork({ card, alt, large = false }: { card: HandCard; alt: string; large?: boolean }) {
  return <Image src={`/api/v1/media/${card.mediaId}.webp`} alt={alt} width={480} height={720}
    sizes={large ? "(max-width: 480px) 90vw, 460px" : "(max-width: 768px) 128px, 190px"} unoptimized
    draggable={false} className="aspect-2/3 h-auto w-full rounded-[inherit] object-contain select-none" />;
}

export function DixitTable({ state, table, participants, ownSeat, busy, play }: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [vote, setVote] = useState<number | null>(null);
  const [clue, setClue] = useState("");
  const [preview, setPreview] = useState<{ card: HandCard; label: string } | null>(null);
  const [scoreboard, setScoreboard] = useState(false);
  const profile = (seat: number) => playerProfile(participants, seat, state.players[seat].name);
  const narrator = ownSeat === table.storyteller;
  const hasChoices = !!play && ownSeat !== undefined && state.choices.length > 0;
  const gallery = state.phase === "vote" || state.phase === "reveal" || state.phase === "over";
  const revealed = state.phase === "reveal" || state.phase === "over";
  const showHand = !gallery && hasChoices;
  const required = state.phase === "submit" && state.players.length === 3 ? 2 : 1;
  const handSelection = table.hand.filter(card => selected.includes(card.slot)).map(card => card.slot);
  const choiceKey = state.phase === "vote" && vote !== null
    ? `vote:${state.round}:${vote}`
    : state.phase !== "vote" && handSelection.length === required
      ? `${state.phase}:${state.round}:${handSelection}` : null;
  const choice = hasChoices ? state.choices.find(item => item.key === choiceKey) : undefined;
  const selectedVote = table.ownVote ?? vote;
  const gain = ownSeat === undefined ? undefined : table.gains[ownSeat];
  const voteCount = state.players.length - 1;
  const submittedCards = state.players.length === 3
    ? table.ready.length ? 1 + (table.ready.length - 1) * 2 : 0
    : table.ready.length;
  const message = (() => {
    if (revealed) return gain ? `+${gain.base + gain.bonus} pontos na rodada` : "Resultado da rodada";
    if (state.phase === "clue") return hasChoices ? "Escolha uma carta e dê uma pista" : "O narrador está preparando a pista";
    if (state.phase === "submit") return hasChoices ? (required === 2 ? "Escolha duas cartas para a pista" : "Escolha uma carta para a pista") : "Aguardando as cartas da mesa";
    if (hasChoices) return "Qual é a carta do narrador?";
    return narrator ? "A mesa está votando" : table.ownVote !== null ? "Voto confirmado" : "A mesa está votando";
  })();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice || ownSeat === undefined || busy || (choice.input && !clue.trim())) return;
    void play?.({ type: "social-choice", game: "dixit", seat: ownSeat, key: choice.key, ...(choice.input ? { text: clue.trim() } : {}) });
  }

  function selectCard(slot: number) {
    if (selected.includes(slot)) setSelected(selected.filter(item => item !== slot));
    else if (required === 1) setSelected([slot]);
    else if (selected.length < required) setSelected([...selected, slot]);
  }

  function renderCard(card: GalleryCard, index: number, inGallery: boolean) {
    const label = `Carta ${index + 1}`;
    const description = card.alt || label;
    const correct = revealed && card.author === table.storyteller;
    const chosen = inGallery ? selectedVote === index : selected.includes(card.slot);
    const canSelect = hasChoices && (!inGallery || state.choices.some(item => item.key === `vote:${state.round}:${index}`));
    const face = <Artwork card={card} alt={description} />;
    return <li key={card.slot} className={cn(
      "group relative w-[clamp(6.5rem,calc((100cqi_-_var(--dixit-gaps))_/_var(--dixit-cards)),11rem)] shrink-0 rounded-xl motion-safe:transition-transform",
      chosen && !revealed && "-translate-y-2",
    )}>
      <div className="relative">
        {canSelect ? <Button type="button" variant="flat" disabled={busy}
          aria-label={`${inGallery ? "Selecionar voto" : "Selecionar"}: ${label}${card.alt ? `, ${card.alt}` : ""}`}
          aria-pressed={chosen} onClick={() => inGallery ? setVote(index) : selectCard(card.slot)}
          className={cn("block h-auto w-full cursor-pointer rounded-xl p-0 border-2 border-transparent bg-background shadow-sm outline-offset-2 motion-safe:transition-transform enabled:hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-primary", chosen && "border-quaternary")}>
          {face}
        </Button> : <div className={cn("rounded-xl border-2 border-transparent bg-background shadow-sm", correct && "border-tertiary", !revealed && chosen && "border-quaternary")}>{face}</div>}
        <Button type="button" size="icon" variant="secondary" aria-label={`Ampliar ${label.toLowerCase()}`}
          className="absolute right-2 bottom-2 size-7 bg-background/90 text-foreground shadow-sm [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
          onClick={() => setPreview({ card, label })}><Expand className="size-3.5" aria-hidden="true" /></Button>
        {!revealed && card.own && <span className="absolute left-2 bottom-2 rounded-lg bg-background/90 px-1.5 py-0.5 text-xs">Sua carta</span>}
      </div>
      {revealed && <div className="mt-1 grid gap-1 px-1 text-xs">
        {correct && <span className="font-semibold text-foreground">Carta da pista</span>}
        {card.author !== undefined && <GameActionPlayer profile={profile(card.author)} />}
        {!!card.voters?.length && <div className="flex flex-wrap gap-1" aria-label="Votos recebidos">
          {card.voters.map(seat => <span key={seat} title={state.players[seat].name} aria-label={state.players[seat].name}>
            <ProfileAvatar profile={profile(seat)} className="size-5" />
          </span>)}
        </div>}
      </div>}
    </li>;
  }

  const rowClass = "mx-auto flex w-max max-w-none items-start gap-3 px-3 pt-5 pb-2 sm:gap-4";
  const cardCount = Math.max(1, gallery ? table.gallery.length : table.hand.length);
  const rowStyle = { "--dixit-cards": cardCount, "--dixit-gaps": `${cardCount + 0.5}rem` } as CSSProperties;
  return <div className="@container grid min-w-0 gap-3">
    <form aria-label="Ações da partida" onSubmit={submit} className="grid min-w-0 grid-rows-[auto_1fr_auto] rounded-panel bg-surface">
      <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
        <span className="shrink-0 pt-1 text-xs font-medium text-muted">Rodada {state.round}</span>
        <div className="grid min-w-0 justify-items-center gap-2 text-center">
          <span className="text-sm font-medium"><GameActionPlayer profile={profile(table.storyteller)} /></span>
          {table.clue && <p className="max-w-[34rem] text-xl font-semibold wrap-anywhere sm:text-3xl">{table.clue}</p>}
        </div>
        <Button type="button" size="sm" variant="outline" aria-label="Ver placar"
          onClick={() => setScoreboard(true)}><Trophy className="size-4" aria-hidden="true" />
          <span className="tabular-nums">{ownSeat === undefined ? "Placar" : state.players[ownSeat].score}</span>
        </Button>
      </div>
      <div className="grid min-h-[min(50dvh,26rem)] min-w-0 content-center">
        {gallery || showHand ? <div className="min-w-0 overflow-x-auto overscroll-x-contain" data-lenis-prevent>
          <ul aria-label={gallery ? "Galeria da rodada" : "Sua mão"} className={rowClass} style={rowStyle}>
            {gallery ? table.gallery.map((card, index) => renderCard(card, index, true))
              : table.hand.map((card, index) => renderCard(card, index, false))}
          </ul>
        </div> : <div className="flex flex-col items-center justify-center gap-4 px-4 py-8">
          {state.phase === "submit" && <div className="flex -space-x-4" aria-label={`${submittedCards} cartas recebidas`}>
            {Array.from({ length: submittedCards }, (_, index) =>
              <div key={index} aria-hidden="true" className="grid aspect-2/3 w-16 rotate-3 place-items-center rounded-lg border border-contrast/15 bg-background text-muted shadow-sm even:-rotate-3 sm:w-20">
                <Layers3 className="size-5" />
              </div>)}
          </div>}
        </div>}
      </div>
      <footer className="grid min-w-0 justify-items-center gap-3 rounded-b-panel border-t border-contrast/8 bg-background/30 px-4 py-4">
        <p className="text-center text-sm font-medium" role="status">{message}</p>
        {hasChoices && state.phase === "clue" && selected.length > 0 && <Input autoFocus aria-label="Sua pista"
          placeholder="Sua pista" maxLength={180} value={clue} onChange={event => setClue(event.target.value)} className="w-full max-w-sm" />}
        {hasChoices && <Button type="submit" disabled={busy || !choice || (!!choice.input && !clue.trim())}>
          {state.phase === "clue" ? "Enviar pista" : state.phase === "vote" ? "Confirmar voto" : required === 2 ? "Enviar cartas" : "Enviar carta"}
        </Button>}
        {!revealed && state.phase !== "clue" && <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Progresso da rodada">
          {state.players.map((person, seat) => state.phase === "vote" && seat === table.storyteller ? null : <span key={seat}
            className="relative" title={person.name} aria-label={`${person.name}: ${table.ready.includes(seat) ? "concluiu" : "aguardando"}`}>
            <ProfileAvatar profile={profile(seat)} className="size-7" />
            {table.ready.includes(seat) && <Check className="absolute -right-1 -bottom-1 size-4 rounded-full bg-tertiary p-0.5 text-tertiary-foreground" aria-hidden="true" />}
          </span>)}
          {state.phase === "vote" && <span className="text-xs text-muted tabular-nums">{table.ready.length}/{voteCount}</span>}
        </div>}
        {revealed && <Button type="button" size="sm" variant="outline" onClick={() => setScoreboard(true)}>Pontos da rodada</Button>}
      </footer>
    </form>
    {!showHand && table.hand.length > 0 && <details className="min-w-0 rounded-panel bg-surface p-3">
      <summary className="cursor-pointer text-sm font-medium">Minha mão</summary>
      <div className="overflow-x-auto overscroll-x-contain" data-lenis-prevent>
        <ul aria-label="Sua mão" className={rowClass}>{table.hand.map((card, index) =>
          <li key={card.slot} className="w-24 shrink-0 rounded-lg">
            <Button type="button" variant="flat" className="block h-auto w-full rounded-lg p-0" aria-label={`Ampliar carta ${index + 1}`}
              onClick={() => setPreview({ card, label: `Carta ${index + 1}` })}><Artwork card={card} alt={card.alt || `Carta ${index + 1}`} /></Button>
          </li>)}</ul>
      </div>
    </details>}
    <Dialog open={preview !== null} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent aria-describedby={undefined} className="w-[min(32rem,calc(100%-2rem))]">
        <DialogTitle>{preview?.label}</DialogTitle>
        {preview && <div className="mx-auto w-[min(100%,48dvh)] rounded-xl"><Artwork card={preview.card} alt={preview.card.alt || preview.label} large /></div>}
      </DialogContent>
    </Dialog>
    <Dialog open={scoreboard} onOpenChange={setScoreboard}>
      <DialogContent aria-describedby={undefined} className="w-[min(30rem,calc(100%-2rem))]">
        <DialogTitle>Placar</DialogTitle>
        <ol className="grid gap-3">
          {state.players.map((person, seat) => ({ person, seat })).sort((a, b) => b.person.score - a.person.score).map(({ person, seat }) => {
            const delta = table.gains[seat];
            return <li key={seat} className="grid gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <GameActionPlayer profile={profile(seat)} />
                <div className="flex items-center gap-2 tabular-nums">
                  {delta && <span className="text-xs text-muted">+{delta.base} da rodada · +{delta.bonus} dos votos</span>}
                  <strong>{person.score}</strong>
                </div>
              </div>
              <progress aria-label={`Progresso de ${person.name}`} max={dixitTargetScore}
                value={Math.min(person.score, dixitTargetScore)}
                className="h-1.5 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-contrast/10 [&::-webkit-progress-value]:bg-quaternary [&::-moz-progress-bar]:bg-quaternary" />
            </li>;
          })}
        </ol>
      </DialogContent>
    </Dialog>
  </div>;
}
