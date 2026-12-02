"use client";
import { playerProfile } from "../player-name";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { soloCardLabel, soloColorNames, soloColors, type SoloAction, type SoloView, type MatchParticipant } from "@croebet/shared";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CardDeck, CardDiscard, CardHand, GameCard, PlayerSeat, SeatSpeech, type TableHeader } from "../table-2d/components";
import { CardTable } from "../table-2d/card-table";
import { useCardMotion } from "../table-2d/card-motion";
import { PileAdjustments, usePileAdjustments } from "../table-2d/pile-adjustments";
import { useTableState } from "../table-2d/use-table-state";
import type { TableMotionOptions } from "../table-2d/motion";
import { Button } from "@/components/ui/button";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { useGameActionBar } from "../use-game-action-bar";
import { SoloCardFaces, soloTableCardLabel } from "./solo-card";
import { soloPalette } from "./artwork";
import { soloTableState } from "./table-model";
type Props = {
  state: SoloView;
  busy: boolean;
  play: (action: SoloAction) => Promise<void>;
  viewerSeat?: number;
  participants: MatchParticipant[];
  header?: TableHeader;
  replayControls?: ReactNode;
  onAnimating?: (busy: boolean) => void;
  version: number;
  motion?: TableMotionOptions;
  isReplay?: boolean;
};

export function SoloTable({ state: view, busy, play, viewerSeat, participants, header,
  replayControls, onAnimating, version, motion = {}, isReplay = false }: Props) {
  const scope = `${motion.scope ?? ""}:${viewerSeat ?? "public"}`;
  const state = useTableState(view, version, scope, soloTableState);
  const board = useRef<HTMLElement>(null);
  const piles = usePileAdjustments();
  const [moving, setMoving] = useState(false);
  useCardMotion(board, version, scope, state.motions, motion, active => {
    setMoving(active);
    onAnimating?.(active);
  }, [], !isReplay && view.move?.kind === "deal");

  const [selected, setSelected] = useState<string | null>(null);
  const [announce, setAnnounce] = useState(false);
  const decision = `${scope}:${version}`;
  const [selectionVersion, setSelectionVersion] = useState(decision);
  if (selectionVersion !== decision) {
    setSelectionVersion(decision);
    setSelected(null);
    setAnnounce(false);
  }

  const legal = isReplay || viewerSeat === undefined ? [] : view.legalActions;
  const actions = busy ? [] : legal;
  const plays = legal.filter((action): action is Extract<SoloAction, { type: "solo-play" }> =>
    action.type === "solo-play" && action.solo === announce);
  const selectedActions = plays.filter(action => action.cardId === selected);
  const targets = [...new Set(selectedActions.flatMap(action => action.target === undefined ? [] : [action.target]))];
  const colorActions = selectedActions.filter(action => action.color !== undefined);
  const hand = viewerSeat === undefined ? [] : view.players[viewerSeat]?.hand ?? [];

  function submit(action: SoloAction) {
    if (busy) return;
    setSelected(null);
    void play(action);
  }

  function choose(cardId: string) {
    if (busy) return;
    const options = plays.filter(action => action.cardId === cardId);
    if (options.length === 1) submit(options[0]);
    else if (options.length) setSelected(cardId === selected ? null : cardId);
  }

  function chooseSeat(seat: number) {
    const action = selectedActions.find(option => option.target === seat);
    if (action) submit(action);
  }

  const labelPrefix = viewerSeat === view.turn ? "Jogar" : "Intervir com";
  const labels = Object.fromEntries(hand.filter(card => plays.some(action => action.cardId === card.id))
    .map(card => [card.id, `${labelPrefix} ${soloCardLabel(card)}`]));
  const draw = actions.find(action => action.type === "solo-draw");
  const pass = actions.find(action => action.type === "solo-pass");
  const call = actions.find(action => action.type === "solo-call");
  const next = actions.find(action => action.type === "solo-next");
  const playerLabel = (seat: number) => <GameActionPlayer profile={playerProfile(participants, seat, view.players[seat].name)} />;
  const status = view.phase === "over" ? <>Vitória: {view.winners.map((seat, index) => <Fragment key={seat}>{index > 0 && ", "}{playerLabel(seat)}</Fragment>)}</>
    : view.phase === "summary" ? "Rodada encerrada"
    : colorActions.length ? "Escolha a cor"
    : targets.length ? "Escolha com quem trocar a mão"
    : viewerSeat === view.turn ? view.penalty ? `Compre ${view.penalty} cartas ou acumule a penalidade` : "Escolha uma carta ou compre"
    : <>Vez de {playerLabel(view.turn)}</>;

  const actionBarSettings = useGameActionBar("solo", [
    { id: "draw", label: "Comprar", defaultKey: "Enter", run: !replayControls && draw && !selected ? () => submit(draw) : undefined },
    { id: "pass", label: "Passar", run: !replayControls && pass ? () => submit(pass) : undefined },
  ]);
  const [drawShortcut, passShortcut] = actionBarSettings.shortcuts.map(shortcut => shortcut.key);
  const actionBar = isReplay && !replayControls ? null : <GameActionBar contained wide={!!replayControls} settings={replayControls ? undefined : actionBarSettings} status={status}>
    {replayControls ?? <>
      {colorActions.length > 0 && <div className="flex gap-2">
        {soloColors.map(color => {
          const action = colorActions.find(option => option.color === color);
          return action && <Button key={color} size="icon-sm" disabled={busy} aria-label={`Escolher ${soloColorNames[color].toLowerCase()}`}
            style={{ background: soloPalette[color].background, color: soloPalette[color].number }} onClick={() => submit(action)}>{soloColorNames[color][0]}</Button>;
        })}
      </div>}
      {selected && <Button size="icon-sm" variant="secondary" aria-label="Cancelar escolha" onClick={() => setSelected(null)}><X className="size-4" /></Button>}
      {pass && <GameShortcutButton label="Passar" shortcut={passShortcut} variant="secondary" onClick={() => submit(pass)} />}
      {draw && <GameShortcutButton className={view.penalty ? undefined : "min-w-24"} label={view.penalty ? `Comprar ${view.penalty}` : "Comprar"} shortcut={selected ? undefined : drawShortcut} onClick={() => submit(draw)} />}
      {next && <Button size="sm" onClick={() => submit(next)}>Próxima rodada</Button>}
      {call ? <Button size="sm" onClick={() => submit(call)}>Solo!</Button> : hand.length === 2 && plays.length > 0 &&
        <Button size="sm" disabled={busy} variant={announce ? "default" : "secondary"} aria-pressed={announce} onClick={() => setAnnounce(!announce)}>Anunciar Solo!</Button>}
    </>}
  </GameActionBar>;
  const top = state.discard.at(-1);
  const cardShape = "aspect-[586/888] w-(--table-card-width)";
  const deckLabel = draw ? view.penalty ? `Comprar ${view.penalty} cartas` : "Comprar carta" : "Baralho";
  const announcement = view.move?.kind === "call" ? view.move.seat
   : view.move && view.log.at(-1) === `${view.players[view.move.seat].name} anunciou Solo!` ? view.move.seat : undefined;

  return <CardTable board={board} label="Mesa do Solo" count={view.players.length} localSeat={viewerSeat} header={header}
    data-testid="solo-table-scene" data-discard-count={view.discard.length} actions={actionBar}
    status={<div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
      {view.direction === 1 ? <ArrowRight className="size-4" aria-label="Sentido horário" /> : <ArrowLeft className="size-4" aria-label="Sentido anti-horário" />}
      <span>Rodada {view.round}</span>
      {view.activeColor && <span className="rounded-md px-2 py-1" style={{ background: soloPalette[view.activeColor].background, color: soloPalette[view.activeColor].number }}>{soloColorNames[view.activeColor]}</span>}
      {view.penalty > 0 && <span>+{view.penalty} acumulado</span>}
      {!isReplay && <PileAdjustments settings={piles} disabled={moving} />}
    </div>}
    center={<div className="flex items-end justify-center gap-2 [--table-card-width:clamp(2.2rem,10cqi,4.75rem)] sm:gap-3">
      <CardDeck style={piles.style("deck")} count={view.deckCount} label={deckLabel} className={cardShape} onChoose={draw && (() => submit(draw))}>
        <SoloCardFaces />
        <span className="absolute inset-x-0 bottom-1 text-center text-xs font-semibold tabular-nums">{view.deckCount}</span>
      </CardDeck>
      <CardDiscard aria-label="Descarte" style={piles.style("discard")} className={cn("grid place-items-center rounded-lg border border-dashed border-contrast/20", cardShape)}>
        {top && <GameCard label={soloTableCardLabel(top.card)} data-table-card={top.id} className={cardShape}><SoloCardFaces card={top.card} /></GameCard>}
      </CardDiscard>
    </div>}
    seat={(seat, local) => {
      const player = view.players[seat];
      const cards = state.hands[seat];
      const visible = local || player.hand ? cards : cards.slice(-8);
      const crowded = local ? visible.length > 4 : !!player.hand && visible.length > 4;
      return <PlayerSeat profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
        className={local ? "w-full" : "w-full max-w-48 rounded-panel bg-surface/65"}
        targetLabel={`Escolher jogador ${player.name}`} choose={!busy && targets.includes(seat) ? () => chooseSeat(seat) : undefined} number
        speech={announcement === seat && <SeatSpeech compact>Solo!</SeatSpeech>}
        summary={<span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted" aria-label={`${player.handCount} cartas`}>{player.handCount}<span className="hidden @[42rem]/table-2d:inline"> cartas</span></span>}>
        <CardHand data-table-anchor={`hand:${seat}`} data-lenis-prevent={crowded || undefined} tabIndex={crowded && !local ? 0 : undefined}
          aria-label={local ? "Sua mão" : `Cartas de ${player.name}`} crowded={crowded} stacked={!local && !crowded} count={visible.length}
          className={local ? "max-w-full pb-3 [--table-card-width:clamp(3.75rem,14cqi,6rem)]"
            : cn("min-h-9 max-w-full gap-0 [--table-card-width:clamp(1.2rem,5.5cqi,2.5rem)] [--table-hand-min-step:0.85rem]",
              !crowded && "[--table-stack-overlap:calc(var(--table-card-width)*0.76)]")}>
          {visible.map(item => {
            const card = item.card;
            return <GameCard key={item.id} label={card && labels[card.id] || soloTableCardLabel(card)}
              onChoose={local && card && labels[card.id] ? () => choose(card.id) : undefined} disabled={busy} selected={local && card?.id === selected}
              data-table-card={item.id} data-table-stacked={!local && !crowded || undefined} data-table-hidden={item.hidden || undefined} className={cardShape}>
              <SoloCardFaces card={card} />
            </GameCard>;
          })}
        </CardHand>
      </PlayerSeat>;
    }} />;
}
