"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { Diamond, Flower, Skull } from "lucide-react";
import type { SkullCard as CardType, SocialView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import type { GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import type { GameHistoryEntry } from "../game-history";
import { playerProfile } from "../player-name";
import { CardFaces, PlayerSeat, SeatSpeech } from "../table-2d/components";
import { GameTable, TableCenter, TableMotionLayer } from "../table-2d/layout";
import { tableSeats } from "../table-2d/seat-layout";
import { OvalTable } from "../table-2d/oval-table";

import { useSkullMotion } from "./skull-motion";
import type { TableMotionOptions } from "../table-2d/motion";

const stackStep = 8;
const colors = ["#c35e84", "#4987c7", "#a481d3", "#d59c41", "#4caa8a", "#d57450"];

export function getSkullPlayerColor(seat: number) {
  return colors[seat % colors.length];
}
/** Artwork is presentation data; hidden faces always use only the common back. */
export function SkullCard({ card, seat, artwork }: { card: CardType | null; seat: number; artwork?: Partial<Record<CardType | "back", string>> }) {
  const face = (kind: CardType | null) => {
    const Icon = kind === "flower" ? Flower : kind === "skull" ? Skull : Diamond;
    const src = artwork?.[kind ?? "back"];
    return <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-full border-2 border-white/35" style={{backgroundColor:getSkullPlayerColor(seat)}}>
      {src ? <Image src={src} alt="" fill sizes="104px" draggable={false} className="object-cover" /> : <Icon aria-hidden="true" className="size-3/5 text-white" />}
    </span>;
  };
  return <span data-skull-disc role="img" aria-label={card === "flower" ? "Flor" : card === "skull" ? "Caveira" : "Disco fechado"}
    className="relative block size-(--skull-card-size) shrink-0 rounded-full shadow-md [perspective:700px]">
    <CardFaces front={card === null ? undefined : face(card)} back={face(null)}/>
  </span>;
}

type Props = { state: SocialView; participants: readonly {seat:number; username?:string; avatarUrl:string|null; equippedHatUrl?: string | null}[]; ownSeat?: number; playing: boolean; busy: boolean; play?: GameTableProps["play"]; header?: ReactNode; aside?: ReactNode; history: GameHistoryEntry[]; replayControls?: ReactNode; resultControl?: ReactNode; motion?: TableMotionOptions; onAnimating?: (busy:boolean)=>void };
export function SkullTable({ state, participants, ownSeat, playing, busy, play, header, aside, history, replayControls, resultControl, motion = {}, onAnimating }: Props) {
  const table = state.skull!;
  const board = useRef<HTMLElement>(null);
  const pending = useRef(false);
  const [animating,setAnimating] = useState(false);
  useSkullMotion(board,state,ownSeat,motion,value=>{setAnimating(value);onAnimating?.(value);});
  const locked = busy || animating;
  const available = playing && ownSeat !== undefined && play ? state.choices : [];
  const send = (key: string) => {
    if (locked || pending.current || ownSeat === undefined || !play || !available.some(c => c.key === key)) return;
    pending.current = true;
    void Promise.resolve(play({type:"social-choice", game:"skull", seat:ownSeat, key})).finally(() => { pending.current = false; });
  };
  const actionFor = (prefix: string) => available.find(c => c.key.split("@")[0] === prefix);
  const revealed = table.seats.flatMap((pile, seat) => pile.revealed.map((card, index) => ({card, seat, index}))).sort((a, b) => Number(a.card === "skull") - Number(b.card === "skull"));
  const center = <div className={cn("relative grid justify-items-center gap-2 text-center text-sm",revealed.length > 0 && "pb-6")}>
    {table.bid === 0 && <strong aria-label={`${table.total} ${table.total === 1 ? "disco na mesa" : "discos na mesa"}`} className="max-w-36 text-xl leading-tight sm:text-3xl">{table.total}</strong>}
    {revealed.length > 0 && <>
      <ol aria-label="Discos revelados" className="flex flex-wrap justify-center gap-y-2 [--skull-card-size:clamp(3.5rem,min(12dvh,16cqi),6.5rem)]"
        style={{width:`min(56cqi, calc(var(--skull-card-size) * ${1 + (revealed.length - 1) * 0.8}))`, paddingRight:"calc(var(--skull-card-size) * 0.2)"}}>
        {revealed.map(({card,seat,index})=><li key={`${seat}:${index}`} data-skull-piece={`reveal:${seat}:${index}`} className="w-[calc(var(--skull-card-size)*0.8)] shrink-0" aria-label={`${card === "flower" ? "Flor" : "Caveira"} de ${state.players[seat].name}`} title={state.players[seat].name}>
          <SkullCard card={card} seat={seat}/>
        </li>)}
      </ol>
      <span className="absolute bottom-full mb-2 whitespace-nowrap text-xs text-muted">{table.progress} flores reveladas</span>
    </>}
  </div>;
  const positions = tableSeats(state.players.length, ownSeat).seats;
  const seat = (id: number, local = false) => {
    const player = state.players[id], pile = table.seats[id], reveal = actionFor(`reveal:${id}`);
    const leading = table.challenger === id && table.bid > 0 && !pile.passed;
    const current = playing && state.turn === id;
    const position = positions.find(p => p.seat === id);
    const insetTop = state.players.length === 6 && position?.row === 1;
    const side = local || position?.row === 3 ? "top" : position?.row === 1 ? "bottom" : (position?.column ?? 5) < 5 ? "right" : "left";
    const speech = (!player.active || pile.passed || pile.bid > 0) && <SeatSpeech side={side} contentClassName={leading ? "bg-brand text-white" : undefined}>
      <span data-skull-bid={leading ? "leading" : pile.passed ? "passed" : pile.bid ? "previous" : undefined}
        aria-label={!player.active ? "Eliminado" : pile.passed ? pile.bid ? `Passou após lance de ${pile.bid}` : "Passou" : `Lance ${pile.bid}`}
        className={cn("min-w-5 text-center text-lg leading-6 tabular-nums",leading ? "font-bold text-white" : "text-muted",pile.passed && pile.bid > 0 && "line-through")}>
        {!player.active || (pile.passed && !pile.bid) ? "X" : pile.bid}
      </span>
    </SeatSpeech>;
    const pileButton = <Button variant="flat" aria-label={`Revelar pilha de ${player.name}`} disabled={locked || !reveal}
        onClick={() => reveal && send(reveal.key)} className="relative grid h-auto min-h-0 min-w-0 rounded-full p-0 disabled:opacity-100 enabled:ring-2 enabled:ring-secondary">
        {pile.count > 0 ? <span className="relative block size-(--skull-card-size)">
          {Array.from({length:pile.count},(_,i)=><span key={i} data-skull-piece={`stack:${id}:${i}`} className="absolute inset-0" style={{transform:`translateY(${-i*stackStep}px)`}}><SkullCard seat={id} card={null}/></span>)}
        </span> : <span data-skull-empty-pile aria-hidden="true" className="block size-(--skull-card-size) rounded-full border-2 border-dashed opacity-60" style={{borderColor:getSkullPlayerColor(id)}} />}
      </Button>;
    const stack = <div role="group" aria-label={`Tabuleiro de ${player.name}: ${player.score} de 2 desafios`}
      data-table-anchor={`stack:${id}`} data-skull-motion-mat={id} aria-current={current || undefined} data-skull-mat={player.score > 0 ? "dark" : "light"}
      className={cn("relative grid size-[calc(var(--skull-card-size)+2.25rem)] place-items-center rounded-lg border-2 p-4 transition-[background-color,box-shadow] motion-reduce:transition-none backdrop-blur-lg", current && "ring-2 ring-brand ring-offset-2 ring-offset-background")}
      style={{backgroundColor:player.score > 0 ? "#201a25" : `${getSkullPlayerColor(id)}40`,borderColor:getSkullPlayerColor(id)} as CSSProperties}>
      {side !== "top" && speech}
      {!local && pile.count > 0 ? <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={busy || !reveal ? 0 : undefined} aria-label={`Pilha de ${player.name}`} className="block rounded-full focus-visible:outline-2 focus-visible:outline-brand">
            {pileButton}
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom">{pile.count} {pile.count === 1 ? "disco" : "discos"}</TooltipContent>
      </Tooltip> : (
        pileButton
      )}
    </div>;
    const handGroup = (kind: CardType) => <div data-table-anchor={`hand:${id}:${kind}`} className="pb-4">
      <div className="flex -space-x-[calc(var(--skull-card-size)*0.8)]">
        {table.ownHand.filter(card=>card===kind).map((card,i)=>{
          const choice=actionFor(`place:${card}`);
          return <Button data-skull-piece={`hand:${id}:${card}:${i}`} variant="flat" key={i} aria-label={`Jogar ${card==="flower"?"flor":"caveira"}`} disabled={locked||!choice}
            onClick={()=>choice&&send(choice.key)} className="relative h-auto rounded-full p-0 disabled:opacity-100 enabled:hover:-translate-y-1 focus-visible:outline-2 focus-visible:outline-brand transition-transform"><SkullCard card={card} seat={id}/></Button>;
        })}
      </div>
    </div>;
    return <PlayerSeat seat={id} identityBadge={<span data-table-anchor={`identity:${id}`} className="absolute inset-x-0 top-0 h-6" aria-hidden="true" />} profile={playerProfile(participants,id,player.name)}
      identityClassName="justify-center" inactive={!player.active} className={cn("max-sm:gap-0.5",local?"w-fit max-w-full pt-0":"w-full max-w-52",insetTop && position?.column === 1 && "@[54rem]/table-oval:translate-x-[min(8cqi,6rem)]",insetTop && position?.column === 9 && "@[54rem]/table-oval:-translate-x-[min(8cqi,6rem)]")} avatarSize="xs"
      speech={side === "top" ? speech : undefined}>
      {local ? <div data-table-anchor={`hand:${id}`} aria-label="Sua mão" className="grid grid-cols-[1fr_auto_1fr] items-end gap-4 sm:gap-8 [--skull-card-size:clamp(3.75rem,min(12dvh,18vw),7rem)]">
        {handGroup("flower")}{stack}{handGroup("skull")}
      </div> : stack}

    </PlayerSeat>;
  };
  return <GameTableLayout history={history} aside={aside} fillViewport mobileAsideHeight="5rem" topContent={<>{header}{replayControls && <GameActionBar contained>{replayControls}</GameActionBar>}</>}>
    <GameTable ref={board} aria-label="Mesa de Skull" data-testid="skull-table" className="@container/table-oval flex min-h-0 flex-1 flex-col [--skull-card-size:clamp(3rem,min(11dvh,19vw),6.5rem)] max-sm:[--skull-card-size:clamp(3rem,min(10dvh,18vw),6.5rem)]">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <TableCenter data-skull-surface className="pointer-events-none inset-x-[15%] top-[8%] bottom-0">{center}</TableCenter>
        <div className="relative min-h-0 flex-1"><OvalTable count={state.players.length} localSeat={ownSeat} live={playing} fitHeight surfaceClassName="bg-transparent! [box-shadow:none]!" center={null} centerSpace={<span className="block size-16" />} seat={id => seat(id)} /></div>
      {ownSeat !== undefined && <div className="relative z-10 flex shrink-0 justify-center">{seat(ownSeat, true)}</div>}
      </div>
      <div data-skull-actions className="flex h-16 shrink-0 items-center justify-center">
        <GameActionBar contained inlineStatus status={<span className="line-clamp-2">{state.heading}</span>}
          panelClassName="h-16 w-full flex-nowrap [&>[role=status]]:max-w-[45%] [&>[role=status]]:shrink-0">
          <div role="group" aria-label="Ações do Skull" className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto" data-lenis-prevent>
            {available.filter(c => !c.key.startsWith("reveal:")).sort((a, b) => Number(b.key.split("@")[0] === "pass") - Number(a.key.split("@")[0] === "pass")).map(choice => {
              const number = choice.key.startsWith("bid:") ? choice.key.split("@")[0].split(":")[1] : null;
              return <Button key={choice.key} variant="secondary" aria-label={choice.label} disabled={locked}
                className={number ? "min-w-11 tabular-nums" : "shrink-0"} onClick={() => send(choice.key)}>
                {number ?? choice.label}
              </Button>;
            })}
          </div>
          {resultControl}
        </GameActionBar>
      </div>
      <TableMotionLayer />
    </GameTable>
  </GameTableLayout>;
}
