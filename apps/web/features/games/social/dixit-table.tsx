"use client";

import Image from "next/image";
import { Check, Expand, Trophy } from "lucide-react";
import { useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import type { DixitTable as TableView, SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionPlayer } from "../game-action-bar";
import type { GameTableProps } from "../game-module";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { useGameSidebar } from "../game-table-layout";
import { playerProfile } from "../player-name";

type Card = TableView["hand"][number];
type GalleryCard = TableView["gallery"][number];
type BoardProps = {
  state: SocialView;
  table: TableView;
  participants: readonly { seat: number; username?: string; avatarUrl: string | null }[];
  ownSeat?: number;
};

function Artwork({ card, alt, large = false }: { card: Card; alt: string; large?: boolean }) {
  return <Image src={`/api/v1/media/${card.mediaId}.webp`} alt={alt} width={480} height={720}
    sizes={large ? "(max-width: 480px) 90vw, 460px" : "(max-width: 768px) 128px, 190px"} unoptimized
    draggable={false} className="aspect-2/3 h-auto w-full rounded-[inherit] object-contain select-none" />;
}

function RoundPoints({ gain, name }: { gain: TableView["gains"][number]; name: string }) {
  return <span role="group" aria-label={`Pontos de ${name} nesta rodada`}
    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums">
    {gain.base > 0 && <span aria-label={`+${gain.base} pontos da rodada`} title={`+${gain.base} pontos da rodada`}
      className="rounded-full bg-tertiary px-1.5 text-tertiary-foreground">+{gain.base}</span>}
    {gain.bonus > 0 && <span aria-label={`+${gain.bonus} pontos pelos votos recebidos`} title={`+${gain.bonus} pelos votos recebidos`}
      className="rounded-full bg-quaternary px-1.5 text-quaternary-foreground">+{gain.bonus}</span>}
    {gain.base + gain.bonus === 0 && <span className="text-muted">0</span>}
  </span>;
}

export function DixitScoreboard({ state, table, participants, ownSeat, playing }: BoardProps & { playing: boolean }) {
  const standings = state.players.map((player, seat) => ({ player, seat })).sort((a, b) => b.player.score - a.player.score);
  const decisions = playing && (state.phase === "submit" || state.phase === "vote");
  return <GamePlayersPanel label="Placar">
    {standings.map(({ player, seat }) => {
      const gain = table.gains[seat];
      const ready = decisions && table.ready.includes(seat);
      return <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
        bot={player.kind !== "human"} current={playing && state.phase === "clue" && table.storyteller === seat}
        detail={gain ? <RoundPoints gain={gain} name={player.name} /> : seat === ownSeat ? "Você" : undefined}
        summary={<span className="ml-auto flex shrink-0 items-center gap-1.5">
          {state.winners.includes(seat) && <Trophy className="size-3.5 text-tertiary" aria-label="Venceu" />}
          {ready && <Check className="size-3.5 text-tertiary" aria-label={state.phase === "vote" ? "Voto confirmado" : "Cartas enviadas"} />}
          <strong className="text-base leading-none tabular-nums" aria-label={`${player.score} pontos no total`}>{player.score}</strong>
        </span>} />;
    })}
  </GamePlayersPanel>;
}

export function DixitTable({ state, table, participants, ownSeat, busy, play, resultControl }: BoardProps & {
  busy: boolean;
  play?: GameTableProps["play"];
  resultControl?: ReactNode;
}) {
  const { pinned } = useGameSidebar();
  const [selected, setSelected] = useState<number[]>([]);
  const [vote, setVote] = useState<number | null>(null);
  const [clue, setClue] = useState("");
  const [preview, setPreview] = useState<{ card: Card; label: string } | null>(null);
  const profile = (seat: number) => playerProfile(participants, seat, state.players[seat].name);
  const hasChoices = !!play && ownSeat !== undefined && state.choices.length > 0;
  const voting = state.phase === "vote";
  const preparing = state.phase === "clue";
  const revealed = state.phase === "reveal" || state.phase === "over";
  const gallery = voting || revealed;
  const hasHand = table.hand.length > 0;
  const required = state.phase === "submit" && state.players.length === 3 ? 2 : 1;
  const handSelection = table.hand.filter(card => selected.includes(card.slot));
  const choiceKey = voting && vote !== null ? `vote:${state.round}:${vote}`
    : !gallery && handSelection.length === required ? `${state.phase}:${state.round}:${handSelection.map(card => card.slot)}` : null;
  const choice = hasChoices ? state.choices.find(item => item.key === choiceKey) : undefined;
  const selectedVote = table.ownVote ?? vote;
  const deckBacks = preparing ? 1 : table.ready.length === 0 ? 0 : 1 + (table.ready.length - 1) * required;
  const status = (() => {
    if (revealed) return "";
    if (preparing) return hasChoices ? "Escolha uma carta para dar a pista" : "O narrador está preparando a pista";
    if (!voting) return hasChoices
      ? required === 2 ? "Escolha duas cartas para a pista" : "Escolha uma carta para a pista"
      : "Aguardando as cartas da mesa";
    if (hasChoices) return "Qual é a carta do narrador?";
    return table.ownVote !== null ? "Voto confirmado" : "A mesa está votando";
  })();
  const actionLabel = preparing ? "Enviar pista" : voting ? "Confirmar voto" : required === 2 ? "Enviar cartas" : "Enviar carta";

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

  function face(card: GalleryCard, index: number, inGallery: boolean) {
    const label = `Carta ${index + 1}`;
    const canSelect = hasChoices && (inGallery
      ? voting && state.choices.some(item => item.key === `vote:${state.round}:${index}`)
      : !gallery);
    const chosen = inGallery ? voting && selectedVote === index : !gallery && selected.includes(card.slot);
    const correct = inGallery && revealed && card.author === table.storyteller;
    const art = <Artwork card={card} alt={card.alt || label} />;
    const zoom = () => setPreview({ card, label });

    return <div className={cn("group relative rounded-lg motion-safe:transition-transform", chosen && !inGallery && "-translate-y-2")}>
      <Button type="button" variant="flat" disabled={canSelect && busy} onClick={canSelect ? () => inGallery ? setVote(index) : selectCard(card.slot) : zoom}
        aria-label={canSelect ? `${inGallery ? "Selecionar voto" : "Selecionar"}: ${label}${card.alt ? `, ${card.alt}` : ""}` : `Ampliar ${label.toLowerCase()}`}
        aria-pressed={canSelect ? chosen : undefined}
        className={cn("block h-auto w-full rounded-[inherit] border-0 p-0 outline-offset-2 enabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-primary",
          correct && "ring-2 ring-tertiary", chosen && "ring-2 ring-quaternary")}>
        {art}
      </Button>
      {canSelect && <Button type="button" size="icon" variant="secondary" aria-label={`Ampliar ${label.toLowerCase()}`}
        className="absolute right-1.5 bottom-1.5 size-7 bg-background/90 text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
        onClick={zoom}><Expand className="size-3.5" aria-hidden="true" /></Button>}
      {inGallery && !revealed && card.own && <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-background/90 px-1.5 py-0.5 text-xs">Sua carta</span>}
    </div>;
  }

  const count = Math.max(1, table.gallery.length);
  const rowStyle = { "--dixit-cards": count, "--dixit-gaps": `${count + 0.5}rem` } as CSSProperties;
  const firstCardByAuthor = new Map<number, number>();
  for (const [index, card] of table.gallery.entries()) {
    if (card.author !== undefined && !firstCardByAuthor.has(card.author)) firstCardByAuthor.set(card.author, index);
  }
  const clueCard = preparing && hasChoices ? handSelection[0] : undefined;

  return <>
    <form aria-label="Ações da partida" onSubmit={submit} className={cn(
      "relative flex min-h-[calc(100dvh-var(--header-height)-1.5rem)] min-w-0 flex-col [--dixit-hand-card:clamp(3.75rem,8dvh,5.5rem)]",
      hasHand && "pb-[calc(1.5*var(--dixit-hand-card)+5rem+env(safe-area-inset-bottom))]",
    )}>
      <div className="grid min-w-0 justify-items-center gap-2 px-4 pt-2 text-center">
        <p className="flex flex-wrap items-center justify-center gap-x-2 text-xs font-medium text-muted">
          <span>Rodada {state.round}</span>
          <span aria-hidden="true">·</span>
          <GameActionPlayer profile={profile(table.storyteller)} />
        </p>
        {table.clue && <p className="max-w-[40rem] text-2xl font-semibold wrap-anywhere sm:text-4xl">{table.clue}</p>}
        {status && <p className="text-sm text-muted" role="status">{status}</p>}
      </div>
      <div className="@container grid min-w-0 flex-1 content-center py-4">
        {gallery ? <div className="min-w-0 overflow-x-auto overscroll-x-contain" data-lenis-prevent>
          <ul aria-label="Galeria da rodada" className="mx-auto flex w-max items-start gap-3 px-3 py-2 sm:gap-4" style={rowStyle}>
            {table.gallery.map((card, index) => {
              const author = card.author;
              const gain = author !== undefined && firstCardByAuthor.get(author) === index ? table.gains[author] : undefined;
              return <li key={card.slot}
                className="grid w-[clamp(7rem,calc((100cqi_-_var(--dixit-gaps))_/_var(--dixit-cards)),min(11rem,23dvh))] shrink-0 content-start gap-2">
                {revealed && author !== undefined && <div className="flex min-h-6 min-w-0 items-center justify-between gap-1 whitespace-nowrap text-xs">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ProfileAvatar profile={profile(author)} className="size-5 shrink-0" />
                    <span className="truncate" title={state.players[author].name}>{state.players[author].name}</span>
                  </span>
                  {gain && <RoundPoints gain={gain} name={state.players[author].name} />}
                </div>}
                {face(card, index, true)}
                {revealed && <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                  {author === table.storyteller && <span className="font-medium">Carta da pista</span>}
                  {!!card.voters?.length && <ul className="flex flex-wrap -space-x-1.5" aria-label="Votos recebidos">
                    {card.voters.map(seat => <li key={seat} title={state.players[seat].name} aria-label={state.players[seat].name}>
                      <ProfileAvatar profile={profile(seat)} className="size-5 ring-2 ring-background" />
                    </li>)}
                  </ul>}
                </div>}
              </li>;
            })}
          </ul>
        </div> : clueCard ? <div className="mx-auto w-[clamp(6rem,21dvh,11rem)] rounded-xl">
          <Artwork card={clueCard} alt="" />
        </div> : deckBacks > 0 && <div className="flex items-center justify-center -space-x-[clamp(2.5rem,10vw,5rem)] px-4 py-3"
          role="img" aria-label={preparing ? "Verso do baralho" : deckBacks === 1 ? "Uma carta enviada" : `${deckBacks} cartas enviadas`}>
          {Array.from({ length: deckBacks }, (_, index) =>
            <Image key={index} src="/games/dixit/card.png" alt="" width={586} height={888} unoptimized draggable={false}
              className="aspect-2/3 w-[clamp(4rem,15dvh,8rem)] -rotate-4 rounded-xl object-cover select-none even:rotate-4" />)}
        </div>}
      </div>
      {resultControl && <div className="flex justify-center pb-4">{resultControl}</div>}
      {hasHand && <div data-dixit-hand-dock className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-20",
        pinned && "@3xl:pr-[calc(var(--history-width)+1rem)]",
      )}>
        <div className="pointer-events-auto mx-auto grid w-fit max-w-full min-w-0 justify-items-center px-2">
          {hasChoices && <div className="flex min-w-0 max-w-full items-center justify-center gap-2">
            {preparing && handSelection.length > 0 && <Input autoFocus aria-label="Sua pista" placeholder="Sua pista" maxLength={180}
              value={clue} onChange={event => setClue(event.target.value)} className="w-36 min-w-0 sm:w-64" />}
            <Button type="submit" disabled={busy || !choice || (!!choice.input && !clue.trim())}>{actionLabel}</Button>
          </div>}
          <div className="w-full min-w-0 overflow-x-auto overscroll-x-contain" data-lenis-prevent>
            <ul aria-label="Sua mão" className="mx-auto flex w-max gap-2 px-2 pt-3 pb-1">
              {table.hand.map((card, index) => <li key={card.slot} className="w-(--dixit-hand-card) shrink-0">
                {face(card, index, false)}
              </li>)}
            </ul>
          </div>
        </div>
      </div>}
    </form>
    <Dialog open={preview !== null} onOpenChange={open => { if (!open) setPreview(null); }}>
      <DialogContent aria-describedby={undefined} className="w-[min(32rem,calc(100%-2rem))]">
        <DialogTitle>{preview?.label}</DialogTitle>
        {preview && <div className="mx-auto w-[min(100%,48dvh)] rounded-xl"><Artwork card={preview.card} alt={preview.card.alt || preview.label} large /></div>}
      </DialogContent>
    </Dialog>
  </>;
}
