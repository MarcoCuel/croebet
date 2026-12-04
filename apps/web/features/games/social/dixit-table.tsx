"use client";

import Image from "next/image";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, ChevronDown, ChevronUp, Maximize2, Trophy, X } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent, type ReactNode, type Ref } from "react";
import { dixitTargetScore, type DixitTable as TableView, type SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card as SurfaceCard } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import type { GameTableProps } from "../game-module";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { useGameSidebar } from "../game-table-layout";
import { playerProfile } from "../player-name";
import { dixitCardBack, DixitMotionForm } from "./dixit-motion";
import type { DixitReveal } from "./dixit-reveal";

type Card = TableView["hand"][number];
type GalleryCard = TableView["gallery"][number];
type CardPreview = { card: Card; label: string; cardKey: string; trigger: HTMLButtonElement; source: HTMLImageElement };
type BoardProps = {
  state: SocialView;
  table: TableView;
  participants: readonly { seat: number; username?: string; avatarUrl: string | null }[];
  ownSeat?: number;
};

function Artwork({ card, alt, imageRef, hidden }: { card: Card; alt: string; imageRef?: Ref<HTMLImageElement>; hidden?: boolean }) {
  return <Image src={`/api/v1/media/${card.mediaId}.webp`} alt={alt} width={480} height={720}
    ref={imageRef} loading={imageRef ? "eager" : undefined} unoptimized
    draggable={false} className={cn("aspect-2/3 h-auto w-full rounded-[inherit] object-contain select-none", hidden && "opacity-0")} />;
}

function zoomTransform(from: DOMRect, to: DOMRect) {
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`;
}

function DixitCardPreview({ preview, onClose }: { preview: CardPreview; onClose: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);

  const mountImage = useCallback((art: HTMLImageElement | null) => {
    if (!art) return;
    image.current = art;
    const from = preview.source.getBoundingClientRect();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      animations.current = [
        art.animate([{ transform: zoomTransform(from, art.getBoundingClientRect()) }, { transform: "none" }],
          { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }),
        overlay.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" }),
      ];
    }
    return () => {
      for (const animation of animations.current) animation.cancel();
      image.current = null;
    };
  }, [preview]);

  function close() {
    if (closing.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    closing.current = true;
    const art = image.current!;
    const backdrop = overlay.current!;
    const current = art.getBoundingClientRect();
    const opacity = getComputedStyle(backdrop).opacity;
    for (const animation of animations.current) animation.cancel();
    const resting = art.getBoundingClientRect();
    const source = preview.source.getBoundingClientRect();
    const visibleSource = preview.source.isConnected && source.width > 0 && source.height > 0 &&
      source.right > 0 && source.left < window.innerWidth && source.bottom > 0 && source.top < window.innerHeight;
    const options = { duration: 220, easing: "ease-in-out", fill: "forwards" } as const;
    const exit = art.animate([
      { transform: zoomTransform(current, resting), opacity: 1 },
      visibleSource ? { transform: zoomTransform(source, resting), opacity: 1 } : { opacity: 0 },
    ], options);
    animations.current = [exit, backdrop.animate([{ opacity }, { opacity: 0 }], options)];
    exit.onfinish = onClose;
  }

  return <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
    <Dialog.Portal>
      <Dialog.Overlay ref={overlay} className="fixed inset-0 z-50 bg-black/90" data-lenis-prevent />
      <Dialog.Content aria-describedby={undefined}
        className="fixed inset-0 z-50 grid place-items-center overflow-hidden px-4 py-14 outline-none"
        data-lenis-prevent
        onClick={event => { if (event.target === event.currentTarget) close(); }}
        onCloseAutoFocus={event => {
          event.preventDefault();
          preview.trigger.focus({ preventScroll: true });
        }}>
        <Dialog.Title className="sr-only">{preview.label}</Dialog.Title>
        <div className="w-[min(100%,calc((100dvh-7rem)*2/3))] rounded-lg [&>img]:origin-top-left">
          <Artwork card={preview.card} alt={preview.card.alt || preview.label} imageRef={mountImage} />
        </div>
        <Dialog.Close asChild>
          <Button type="button" variant="flat" size="icon" aria-label="Fechar"
            className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] text-white hover:bg-white/15 hover:text-white">
            <X className="size-6" aria-hidden="true" />
          </Button>
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

const revealEntrance = "motion-safe:transition-[opacity,translate] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:opacity-0 motion-safe:starting:translate-y-1";
const badgeEntrance = "motion-safe:transition-[opacity,scale] motion-safe:duration-150 motion-safe:ease-out motion-safe:starting:opacity-0 motion-safe:starting:scale-90";

function visibleSteps(times: readonly number[], elapsed: number) {
  return times.filter(time => time <= elapsed).length;
}

function roundGain(table: TableView, seat: number, reveal?: DixitReveal | null) {
  const gain = table.gains[seat];
  if (!gain || !reveal) return gain;
  const { elapsed, plan } = reveal;
  const baseVisible = elapsed >= plan.base;
  const bonus = gain.bonus ? table.gallery.reduce((sum, card, index) =>
    card.author === seat ? sum + visibleSteps(plan.votes[index], elapsed) : sum, 0) : 0;
  return baseVisible || bonus ? { base: baseVisible ? gain.base : 0, bonus } : undefined;
}

function RoundPoints({ gain, name, animate }: { gain: TableView["gains"][number]; name: string; animate: boolean }) {
  return <span role="group" aria-label={`Pontos de ${name} nesta rodada`}
    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-white">
    {gain.base > 0 && <span aria-label={`+${gain.base} pontos da rodada`} title={`+${gain.base} pontos da rodada`}
      className={cn("rounded-full bg-tertiary px-2", animate && badgeEntrance)}>+{gain.base}</span>}
    {gain.bonus > 0 && <span aria-label={`+${gain.bonus} pontos pelos votos recebidos`} title={`+${gain.bonus} pelos votos recebidos`}
      className={cn("rounded-full bg-quaternary px-2", animate && badgeEntrance)}>+{gain.bonus}</span>}
    {gain.base + gain.bonus === 0 && <span className="text-muted">0</span>}
  </span>;
}

export function DixitScoreboard({ state, table, participants, playing, reveal }: Omit<BoardProps, "ownSeat"> & { playing: boolean; reveal: DixitReveal | null }) {
  const panel = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<HTMLElement, number>());
  const rankPending = !!reveal && reveal.elapsed < reveal.plan.rank;
  const reorder = !!reveal && !rankPending;
  useLayoutEffect(() => {
    const rows = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-player-seat]") ?? []);
    if (rankPending) {
      positions.current = new Map(rows.map(row => [row, row.offsetTop]));
      return;
    }
    const previous = positions.current;
    positions.current = new Map();
    if (!reorder || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animations = rows.flatMap(row => {
      const offset = (previous.get(row) ?? row.offsetTop) - row.offsetTop;
      return offset ? [row.animate([{ translate: `0 ${offset}px` }, { translate: "0 0" }], { duration: 160, easing: "ease-out" })] : [];
    });
    return () => animations.forEach(animation => animation.cancel());
  }, [rankPending, reorder]);

  const standings = state.players.map((player, seat) => {
    const gain = table.gains[seat];
    const before = player.score - (gain ? gain.base + gain.bonus : 0);
    const score = reveal ? before + visibleSteps(reveal.plan.scores[seat] ?? [], reveal.elapsed) : player.score;
    return { player, seat, score, rankScore: rankPending ? before : player.score };
  }).sort((a, b) => b.rankScore - a.rankScore);
  const decisions = playing && (state.phase === "submit" || state.phase === "vote");
  return <div ref={panel}><GamePlayersPanel label="Placar">
    {standings.map(({ player, seat, score }) => {
      const gain = roundGain(table, seat, reveal);
      const ready = decisions && table.ready.includes(seat);
      const progress = Math.min(dixitTargetScore, Math.max(0, score));
      return <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
        bot={player.kind !== "human"} current={playing && state.phase === "clue" && table.storyteller === seat}
        avatarBadge={ready && <span role="img" aria-label={state.phase === "vote" ? "Voto confirmado" : "Cartas enviadas"}
          className="grid size-4 place-items-center rounded-full bg-tertiary text-white">
          <Check className="size-3" strokeWidth={3} aria-hidden="true" />
        </span>}
        detail={(gain || reveal || state.phase === "vote") && <div className="min-h-4">
          {gain && <RoundPoints gain={gain} name={player.name} animate={!!reveal} />}
        </div>}
        summary={<span className="ml-auto flex shrink-0 items-center gap-1.5">
          {!rankPending && state.winners.includes(seat) && <Trophy className="size-3.5 text-tertiary" aria-label="Venceu" />}
          <strong className="text-base leading-none tabular-nums" aria-label={`${score} pontos no total`}>{score}</strong>
        </span>}
        footer={<div role="progressbar" aria-label={`Progresso de ${player.name}`} aria-valuemin={0}
          aria-valuemax={dixitTargetScore} aria-valuenow={progress} aria-valuetext={`${score} de ${dixitTargetScore} pontos`}
          className="h-1.5 overflow-hidden rounded-full bg-contrast/10">
          <div className={cn("h-full rounded-full bg-tertiary", reveal && "motion-safe:transition-[width] motion-safe:duration-[110ms] motion-safe:ease-out")}
            style={{ width: `${(progress / dixitTargetScore) * 100}%` }} />
        </div>} />;
    })}
  </GamePlayersPanel></div>;
}

export function DixitTable({ state, table, participants, ownSeat, busy, play, replaying, resultControl, reveal, finishReveal }: BoardProps & {
  busy: boolean;
  play?: GameTableProps["play"];
  replaying: boolean;
  resultControl?: ReactNode;
  reveal: DixitReveal | null;
  finishReveal: () => void;
}) {
  const { pinned } = useGameSidebar();
  const [selected, setSelected] = useState<number[]>([]);
  const [vote, setVote] = useState<number | null>(null);
  const [clue, setClue] = useState("");
  const [handOpen, setHandOpen] = useState(false);
  const [nextRoundOpen, setNextRoundOpen] = useState(false);
  const [preview, setPreview] = useState<CardPreview | null>(null);
  const [round, setRound] = useState(state.round);
  if (round !== state.round) {
    setRound(state.round);
    setSelected([]);
    setVote(null);
    setClue("");
    setHandOpen(false);
    setNextRoundOpen(false);
    setPreview(null);
  }
  const handId = useId();
  const profile = (seat: number) => playerProfile(participants, seat, state.players[seat].name);
  const nextStoryteller = state.phase === "reveal" ? table.nextStoryteller : undefined;
  const preparingNext = nextRoundOpen && nextStoryteller !== undefined;
  const hasChoices = !!play && ownSeat !== undefined && state.choices.length > 0;
  const voting = state.phase === "vote";
  const preparing = state.phase === "clue" || preparingNext;
  const revealed = (state.phase === "reveal" && !preparingNext) || state.phase === "over";
  const gallery = voting || revealed;
  const hasHand = table.hand.length > 0;
  const choosingHand = hasChoices && !gallery && hasHand;
  const storytellerWaiting = state.phase === "submit" && ownSeat === table.storyteller;
  const showHandDock = hasHand && !choosingHand && !gallery && !storytellerWaiting;
  const waitingForClue = preparing && !choosingHand;
  const largeHand = choosingHand || waitingForClue;
  const required = state.phase === "submit" && state.players.length === 3 ? 2 : 1;
  const handSelection = table.hand.filter(card => selected.includes(card.slot));
  const handPhase = preparingNext ? "clue" : state.phase;
  const handRound = preparingNext ? state.round + 1 : state.round;
  const choiceKey = voting && vote !== null ? `vote:${state.round}:${vote}`
    : !gallery && handSelection.length === required ? `${handPhase}:${handRound}:${handSelection.map(card => card.slot)}` : null;
  const choice = hasChoices ? state.choices.find(item => item.key === choiceKey) : undefined;
  const selectedVote = table.ownVote ?? vote;
  const submittedCount = table.ready.length === 0 ? 0 : 1 + (table.ready.length - 1) * required;
  const showPile = !waitingForClue && !choosingHand && !gallery && submittedCount > 0;
  const handPosition = choosingHand ? "center" : !showHandDock ? "hidden" : !waitingForClue ? "dock" : handOpen ? "open" : "fan";
  const handSlots = table.hand.map(card => card.slot);
  const motionScene = [state.round, state.phase, handPosition, handSlots.join(","),
    gallery ? table.gallery.map(card => card.slot).join(",") : "", showPile ? submittedCount : 0].join(":");
  const status = (() => {
    if (revealed || waitingForClue) return "";
    if (preparing) return choice ? "Escreva uma pista para a carta" : "Escolha uma carta para dar a pista";
    if (voting) {
      if (hasChoices) return choice ? "Confirme seu voto" : "Qual é a carta do narrador?";
      return table.ownVote !== null ? "Voto confirmado" : "A mesa está votando";
    }
    if (!choosingHand) return "Aguardando as cartas da mesa";
    if (choice) return "Confirme sua escolha";
    if (required === 1) return "Escolha uma carta para a pista";
    return handSelection.length === 0 ? "Escolha duas cartas para a pista" : "Escolha mais uma carta para a pista";
  })();
  const confirmLabel = preparing ? "Confirmar pista" : voting ? "Confirmar voto" : required === 2 ? "Confirmar cartas" : "Confirmar carta";
  const storyteller = profile(preparingNext ? nextStoryteller : table.storyteller);

  function openNextRound() {
    finishReveal();
    setSelected([]);
    setClue("");
    setHandOpen(false);
    setNextRoundOpen(true);
  }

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
      : choosingHand);
    const chosen = inGallery ? voting && selectedVote === index : !gallery && selected.includes(card.slot);
    const pending = canSelect && chosen;
    const confirmation = pending && (inGallery || card.slot === selected.at(-1)) ? choice : undefined;
    const editingClue = preparing && !!confirmation?.input;
    const authorVisible = revealed && (!reveal || reveal.elapsed >= reveal.plan.authors[index]);
    const correct = inGallery && authorVisible && card.author === table.storyteller;
    const voters = inGallery && revealed ? card.voters ?? [] : [];
    const votes = reveal && inGallery ? voters.slice(0, visibleSteps(reveal.plan.votes[index], reveal.elapsed)) : voters;
    const cardKey = `${inGallery ? "gallery" : "hand"}:${card.slot}`;
    const art = <Artwork card={card} alt={card.alt || label} hidden={preview?.cardKey === cardKey} />;
    const zoom = (event: MouseEvent<HTMLButtonElement>) => {
      const trigger = event.currentTarget;
      const source = trigger.closest("[data-dixit-card]")?.querySelector("img");
      if (source) setPreview({ card, label, cardKey, trigger, source });
    };

    return <div data-dixit-card={cardKey} className={cn("group relative rounded-lg motion-safe:transition-transform",
      pending && (editingClue ? "-translate-y-10" : "-translate-y-5"))}>
      <Button type="button" variant="flat" disabled={canSelect && busy} onClick={canSelect ? () => inGallery ? setVote(vote === index ? null : index) : selectCard(card.slot) : zoom}
        aria-label={canSelect ? `${inGallery ? "Selecionar voto" : "Selecionar"}: ${label}${card.alt ? `, ${card.alt}` : ""}` : `Ampliar ${label.toLowerCase()}`}
        aria-pressed={canSelect ? chosen : undefined}
        className={cn("block h-auto w-full rounded-[inherit] border-0 p-0 outline-offset-2 enabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-primary",
          chosen && "ring-2 ring-quaternary")}>
        {art}
      </Button>
      {correct && <span aria-hidden="true" className={cn("pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-tertiary",
        reveal && "motion-safe:transition-opacity motion-safe:duration-150 motion-safe:starting:opacity-0")} />}
      {canSelect && <Button type="button" size="icon" variant="secondary" aria-label={`Ampliar ${label.toLowerCase()}`}
        className="absolute right-1 bottom-1 size-8 bg-background/50 text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100"
        onClick={zoom}><Maximize2 className="size-4" aria-hidden="true" /></Button>}
      {inGallery && !revealed && card.own && <span className="pointer-events-none absolute bottom-2 left-2 rounded-xl bg-contrast/12 backdrop-blur-lg p-2 text-xs">Sua carta</span>}
      {votes.length > 0 && <span role="group" aria-label={`${votes.length} ${votes.length === 1 ? "voto recebido" : "votos recebidos"}`}
        className={cn("pointer-events-none absolute top-2 right-2 min-w-6 rounded-full bg-black/70 px-1.5 py-0.5 text-center text-xs font-semibold text-white tabular-nums",
          reveal && badgeEntrance)}><span aria-hidden="true">{votes.length}</span></span>}
      {votes.length > 0 && <ul aria-label="Votos recebidos"
        className="pointer-events-none absolute inset-x-0 bottom-0 grid gap-1 rounded-b-[inherit] bg-linear-to-t from-black/85 to-transparent px-2 pt-5 pb-2 text-xs font-semibold text-white"
        style={{ gridTemplateRows: `repeat(${voters.length},1.5rem)` }}>
        {votes.map(seat => <li key={seat} className={cn("flex min-w-0 items-center gap-1.5", reveal && revealEntrance)}>
          <ProfileAvatar profile={profile(seat)} className="size-6 shrink-0" />
          <span className="truncate" title={state.players[seat].name}>{state.players[seat].name}</span>
        </li>)}
      </ul>}
      {pending && <div className="absolute inset-x-0 top-full mt-1 grid gap-2">
        {editingClue && <Input aria-label="Sua pista" placeholder="Sua pista" maxLength={180}
          value={clue} onChange={event => setClue(event.target.value)}
          className="mx-auto w-[calc(100%-1rem)] rounded-none border-b-2 border-b-foreground/60 bg-transparent px-1 text-center" />}
        <div className="flex justify-center gap-2">
          {confirmation && <Button type="submit" variant="secondary" size="icon" aria-label={confirmLabel} title={confirmLabel}
            disabled={busy || (!!confirmation.input && !clue.trim())} className="rounded-full bg-terti2 bg-tertiary/80 hover:bg-tertiary">
            <Check className="size-5" aria-hidden="true" />
          </Button>}
          <Button variant="destructive" size="icon" aria-label={`Cancelar seleção da carta ${index + 1}`} title="Cancelar seleção"
            disabled={busy} className="rounded-full" onClick={() => inGallery ? setVote(null) : selectCard(card.slot)}>
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>}
    </div>;
  }

  const count = Math.max(1, table.gallery.length);
  const rowStyle = { "--dixit-cards": count, "--dixit-gaps": `${count + 0.5}rem` } as CSSProperties;
  const firstCardByAuthor = new Map<number, number>();
  for (const [index, card] of table.gallery.entries()) {
    if (card.author !== undefined && !firstCardByAuthor.has(card.author)) firstCardByAuthor.set(card.author, index);
  }
  const hand = hasHand && <div className="pointer-events-auto w-full min-w-0 overflow-x-auto overscroll-x-contain" data-dixit-scroll data-lenis-prevent>
    <ul aria-label="Sua mão" className={cn("mx-auto flex w-max gap-2", largeHand ? "px-3 sm:gap-3" : "px-2",
      choosingHand ? preparing ? "py-16" : "py-8" : "pt-3 pb-1")}
      style={largeHand ? {
        "--dixit-hand-count": table.hand.length,
        "--dixit-hand-gaps": `${table.hand.length * 0.75 + 0.75}rem`,
        "--dixit-hand-max": choosingHand ? "min(14rem,33dvh)" : "min(12rem,24dvh)",
      } as CSSProperties : undefined}>
      {table.hand.map((card, index) => <li key={card.slot} className={cn("shrink-0", largeHand
        ? "w-[clamp(8rem,calc((100cqi_-_var(--dixit-hand-gaps))_/_var(--dixit-hand-count)),var(--dixit-hand-max))]"
        : "w-(--dixit-hand-card)")}>
        {face(card, index, false)}
      </li>)}
    </ul>
  </div>;

  return <>
    <DixitMotionForm aria-label="Ações da partida" onSubmit={submit} scene={motionScene} handSlots={handSlots} motionEnabled={!replaying} className={cn(
      "relative flex min-h-[calc(100dvh-var(--header-height)-1.5rem)] min-w-0 flex-col [--dixit-hand-card:clamp(3.75rem,8dvh,5.5rem)]",
      showHandDock && "pb-[calc(1.5*var(--dixit-hand-card)+1.5rem+env(safe-area-inset-bottom))]",
    )}>
      {!preparingNext && table.clue && <SurfaceCard asChild className="mx-auto mt-2 grid w-full max-w-2xl justify-items-center gap-2 px-4 py-4 text-center sm:px-6 sm:py-5">
        <header aria-label="Dica do narrador">
          <ProfileLink profile={storyteller} className="inline-flex min-w-0 max-w-full items-center gap-2 text-sm font-semibold sm:text-base">
            <ProfileAvatar profile={storyteller} className="size-6 shrink-0" />
            <span data-profile-name className="wrap-anywhere">{storyteller.name}</span>
          </ProfileLink>
          <p className="text-xl font-semibold wrap-anywhere sm:text-3xl">{table.clue}</p>
        </header>
      </SurfaceCard>}
      <div className="@container grid min-w-0 flex-1 content-center py-4">
        {waitingForClue ? <div role="status" className="grid justify-items-center gap-3 px-5 text-center">
          <span className="flex max-w-full items-center gap-2.5 text-lg font-semibold sm:text-2xl">
            <ProfileAvatar profile={storyteller} className="size-9 shrink-0 sm:size-11" />
            <span className="wrap-anywhere">{storyteller.name}</span>
          </span>
          <p className="text-2xl font-semibold sm:text-4xl">está preparando a pista</p>
        </div> : choosingHand ? hand : gallery ? <div className="min-w-0 overflow-x-auto overscroll-x-contain" data-dixit-gallery data-dixit-scroll data-lenis-prevent>
          <ul aria-label="Galeria da rodada" className="mx-auto flex w-max items-start gap-3 px-3 pt-1 pb-8 sm:gap-4" style={rowStyle}>
            {table.gallery.map((card, index) => {
              const author = card.author;
              const authorVisible = revealed && author !== undefined && (!reveal || reveal.elapsed >= reveal.plan.authors[index]);
              const gain = authorVisible && firstCardByAuthor.get(author) === index ? roundGain(table, author, reveal) : undefined;
              return <li key={card.slot}
                className="relative grid w-[clamp(7rem,calc((100cqi_-_var(--dixit-gaps))_/_var(--dixit-cards)),min(11rem,23dvh))] shrink-0 content-start gap-2">
                <div className="flex h-6 min-w-0 items-center justify-between gap-1 whitespace-nowrap text-xs">
                  {authorVisible && <span className={cn("flex min-w-0 items-center gap-1.5", reveal && revealEntrance)}>
                    <ProfileAvatar profile={profile(author)} className="size-5 shrink-0" />
                    <span className="truncate" title={state.players[author].name}>{state.players[author].name}</span>
                  </span>}
                  {authorVisible && gain && <RoundPoints gain={gain} name={state.players[author].name} animate={!!reveal} />}
                </div>
                {face(card, index, true)}
                {authorVisible && author === table.storyteller && <span className={cn("absolute top-full mt-2 text-xs font-medium", reveal && revealEntrance)}>Carta da pista</span>}
              </li>;
            })}
          </ul>
        </div> : showPile && <div className="flex items-center justify-center -space-x-[clamp(2.5rem,10vw,5rem)] px-4 py-3"
          role="group" aria-label={submittedCount === 1 ? "Uma carta enviada" : `${submittedCount} cartas enviadas`}>
          {Array.from({ length: submittedCount }, (_, index) => <div key={index} data-dixit-card={`pile:${index}`} data-dixit-angle={index % 2 ? 4 : -4}
            className="w-[clamp(4rem,15dvh,8rem)] min-w-0 -rotate-4 rounded-xl even:rotate-4">
            {index === 0 && table.submittedClueCard
              ? <Artwork card={table.submittedClueCard} alt={table.submittedClueCard.alt || "Sua carta da pista"} />
              : <Image src={dixitCardBack} alt="" width={586} height={888} unoptimized draggable={false}
                className="aspect-2/3 w-full rounded-[inherit] object-cover select-none" />}
          </div>)}
        </div>}
      </div>
      <div className={cn("shrink-0", gallery && "min-h-16")}>
        {status && <GameActionBar contained inlineStatus status={status} />}
        {play && ownSeat !== undefined && nextStoryteller !== undefined && !nextRoundOpen && <GameActionBar contained>
          <Button variant="secondary" onClick={openNextRound}>Próxima</Button>
        </GameActionBar>}
        {resultControl && <div className="flex justify-center pb-4">{resultControl}</div>}
      </div>
      {showHandDock && <div data-dixit-hand-dock className={cn(
        "pointer-events-none fixed inset-x-0 z-20",
        waitingForClue && !handOpen ? "bottom-0" : "bottom-[max(0.5rem,env(safe-area-inset-bottom))]",
        pinned && "@3xl:pr-[calc(var(--history-width)+1rem)]",
      )}>
        {waitingForClue ? <div className="@container mx-auto grid min-w-0 justify-items-center">
          <Button variant={handOpen ? "secondary" : "flat"} size="icon" aria-expanded={handOpen} aria-controls={handId}
            aria-label={handOpen ? "Recolher sua mão" : "Expandir sua mão"} onClick={() => setHandOpen(!handOpen)}
            className={cn("pointer-events-auto", !handOpen && "relative isolate block h-auto w-auto overflow-hidden rounded-none px-3 hover:bg-transparent")}>
            {handOpen ? <ChevronDown className="size-5" aria-hidden="true" /> : <>
              <span aria-hidden="true" className="flex h-[clamp(4.5rem,12dvh,7rem)] items-start justify-center -space-x-24 pt-3">
                {table.hand.slice(0, 3).map((card, index) => <span key={card.slot} data-dixit-card={`hand:${card.slot}`} data-dixit-angle={(index - 1) * 8}
                  className={cn("block w-32 rounded-xl shadow-lg", index === 1 ? "relative z-10" : "translate-y-3", index === 0 && "-rotate-8", index === 2 && "rotate-8")}>
                  <Artwork card={card} alt="" />
                </span>)}
              </span>
              <span className="absolute top-5 left-1/2 z-20 grid size-8 -translate-x-1/2 place-items-center rounded-full bg-background/90 text-foreground">
                <ChevronUp className="size-5" aria-hidden="true" />
              </span>
            </>}
          </Button>
          <div id={handId} hidden={!handOpen} className="w-full min-w-0">{handOpen && hand}</div>
        </div> : <div className="mx-auto w-fit max-w-full min-w-0 px-2">{hand}</div>}
      </div>}
    </DixitMotionForm>
    {preview && <DixitCardPreview preview={preview} onClose={() => setPreview(null)} />}
  </>;
}
