"use client";
import { playerProfile } from "../player-name";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { soloCardLabel, soloColorNames, soloColors, type SoloAction, type SoloView, type MatchParticipant } from "@croebet/shared";
import { PlayingCardsFan, RefreshCcw, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CardDeck, CardDiscard, CardHand, GameCard, LocalPlayerSeat, PlayerSeat, SeatSpeech, TableHeading, type TableHeader } from "../table-2d/components";
import { MatchHeader } from "@/components/layout/match-navbar";
import { GameTable, TableMotionLayer } from "../table-2d/layout";
import { OvalTable } from "../table-2d/oval-table";
import { useSoloTableMotion } from "./solo-table-motion";
import { GameTableLayout } from "../game-table-layout";
import type { GameHistoryEntry } from "../game-history";
import { PlayerTargetButton } from "../player-target-picker";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { useTableState } from "../table-2d/use-table-state";
import type { TableMotionOptions } from "../table-2d/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { useGameActionBar } from "../use-game-action-bar";
import { SoloCardFaces, soloTableCardLabel } from "./solo-card";
import { soloCardColors } from "./solo-card-art";
import { compareSoloHandCards, soloTableState } from "./table-model";
type Props = {
  state: SoloView;
  busy: boolean;
  play: (action: SoloAction) => Promise<void>;
  viewerSeat?: number;
  participants: MatchParticipant[];
  header?: TableHeader;
  history?: GameHistoryEntry[];
  notice?: ReactNode;
  replayControls?: ReactNode;
  resultControl?: ReactNode;
  onAnimating?: (busy: boolean) => void;
  version: number;
  motion?: TableMotionOptions;
  isReplay?: boolean;
};

export function SoloTable({ state: view, busy, play, viewerSeat, participants, header, history, notice,
  replayControls, resultControl, onAnimating, version, motion = {}, isReplay = false }: Props) {
  const scope = `${motion.scope ?? ""}:${viewerSeat ?? "public"}`;
  const state = useTableState(view, version, scope, soloTableState);
  const board = useRef<HTMLElement>(null);
  const playArea = useRef<HTMLDivElement>(null);
  const liveLayout = !isReplay;
  const playedFromRef = useRef<{ id: string; version: number; lift: number } | null>(null);
  useSoloTableMotion(board, version, scope, state, motion, onAnimating, !isReplay, playedFromRef);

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
  const playableCards = new Set(plays.map(action => action.cardId));
  const selectedActions = plays.filter(action => action.cardId === selected);
  const targets = [...new Set(selectedActions.flatMap(action => action.target === undefined ? [] : [action.target]))];
  const colorActions = selectedActions.filter(action => action.color !== undefined);
  const hand = viewerSeat === undefined ? [] : view.players[viewerSeat]?.hand ?? [];

  function rememberCardOrigin(target: EventTarget) {
    const table = board.current;
    if (!table || !(target instanceof Element)) return;
    const selectedId = selected && state.mapping[selected];
    const card = target.closest("[data-table-live-hand] [data-table-card]")
      ?? (selectedId && table.querySelector(`[data-table-card="${CSS.escape(selectedId)}"]`));
    const id = card && card.getAttribute("data-table-card");
    const face = card && card.querySelector("[data-table-hand-face]");
    if (card && id && face) {
      playedFromRef.current = { id, version, lift: face.getBoundingClientRect().top - card.getBoundingClientRect().top };
    }
  }

  function submit(action: SoloAction) {
    if (busy) return;
    setSelected(null);
    void play(action);
  }

  function choose(cardId: string) {
    const options = plays.filter(action => action.cardId === cardId);
    if (!options.length) {
      toast.info(view.phase === "playing" ? "Esta carta não pode ser jogada agora." : "A rodada já terminou.", { id: "solo-card-feedback" });
    } else if (busy) {
      toast.info("Aguarde a sincronização da partida e tente novamente.", { id: "solo-card-feedback" });
    } else if (options.length === 1) {
      submit(options[0]);
    } else {
      setSelected(cardId === selected ? null : cardId);
    }
  }

  function chooseSeat(seat: number) {
    const action = selectedActions.find(option => option.target === seat);
    if (action) submit(action);
  }

  const labelPrefix = viewerSeat === view.turn ? "Jogar" : "Intervir com";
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
  const top = state.discard.at(-1);
  const underneath = state.discard.at(-2);
  const cardShape = "aspect-[586/888] w-(--table-card-width)";
  const deckLabel = draw ? view.penalty ? `Comprar ${view.penalty} cartas` : "Comprar carta" : "Baralho";
  const announcement = view.move?.kind === "call" ? view.move.seat
   : view.move && view.log.at(-1) === `${view.players[view.move.seat].name} anunciou Solo!` ? view.move.seat : undefined;

  function renderSeat(seat: number, local: boolean) {
    const player = view.players[seat];
    const cards = state.hands[seat];
    const visible = local ? cards.toSorted(compareSoloHandCards) : player.hand ? cards : cards.slice(-8);
    const revealedOpponent = !local && player.hand !== null && visible.length > 0;
    const Seat = local ? LocalPlayerSeat : PlayerSeat;
    return <Seat label="Cartas da sua vaga" regionClassName="w-full min-w-0 [--table-card-width:clamp(3.75rem,14vw,6rem)]"
      profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
      className="w-full"
      identityClassName="justify-center [contain:inline-size]"
      targetLabel={`Escolher jogador ${player.name}`} choose={!busy && targets.includes(seat) ? () => chooseSeat(seat) : undefined} number
      speech={announcement === seat && <SeatSpeech compact>Solo!</SeatSpeech>}
      summary={<span className="inline-flex shrink-0 items-center gap-2 ml-2 whitespace-nowrap text-sm tabular-nums text-muted">
        <PlayingCardsFan className="size-4" aria-hidden="true" />
        <span>{player.handCount}<span className="sr-only"> {player.handCount === 1 ? "carta" : "cartas"}</span></span>
      </span>}>
      <CardHand data-table-anchor={`hand:${seat}`} data-table-live-hand={local && !isReplay ? "" : undefined}
        data-lenis-prevent={local || revealedOpponent || undefined} tabIndex={revealedOpponent ? 0 : undefined}
        aria-label={local ? "Sua mão" : `Cartas de ${player.name}`} crowded={local} stacked={!local} count={visible.length}
        className={local ? cn(
          // Keep room for raised cards and focus outlines inside the scroller without moving the seat.
          "[--table-hand-top:calc(var(--table-card-width)*888/586/6+0.25rem)]",
          "-mt-(--table-hand-top) -mb-2 pt-(--table-hand-top) min-h-[calc(var(--table-card-width)*888/586+var(--table-hand-top)+0.5rem)]",
          "max-w-full justify-center-safe overscroll-x-contain scroll-px-2",
        )
          : cn("min-h-9 max-w-full gap-0",
            revealedOpponent
              ? "justify-center-safe overflow-x-auto overscroll-x-contain [--table-stack-overlap:calc(var(--table-card-width)*0.56)]"
              : "[--table-stack-overlap:calc(var(--table-card-width)*0.82)] max-sm:[--table-stack-overlap:calc(var(--table-card-width)*0.88)]")}>
        {visible.map(item => {
          const card = item.card;
          const playable = local && card && playableCards.has(card.id);
          const label = playable ? `${labelPrefix} ${soloCardLabel(card)}` : soloTableCardLabel(card);
          return <GameCard key={item.id} label={label}
            inHand={local} stableHitbox={local} onChoose={local && !isReplay && card ? () => choose(card.id) : undefined} selected={local && card?.id === selected}
            data-table-card={item.id} data-table-stacked={!local || undefined} data-table-hidden={item.hidden || undefined} className={cardShape}>
            <SoloCardFaces card={card} />
          </GameCard>;
        })}
      </CardHand>
    </Seat>;
  }

  const localHand = viewerSeat === undefined ? undefined : renderSeat(viewerSeat, true);
  const actionBar = isReplay && !replayControls ? null : <GameActionBar contained={!liveLayout} anchor={playArea} above={localHand}
    aboveClassName="w-[min(56rem,var(--game-action-anchor-width,100%),100%)]" wide={!!replayControls}
    inlineStatus={!!resultControl} settings={replayControls || resultControl ? undefined : actionBarSettings} status={status}>
    {replayControls ?? resultControl ?? <>
      {colorActions.length > 0 && <div className="flex gap-2">
        {soloColors.map(color => {
          const action = colorActions.find(option => option.color === color);
          return action && <Button key={color} size="icon-sm" variant="flat" disabled={busy} aria-label={`Escolher ${soloColorNames[color].toLowerCase()}`}
            className={soloCardColors[color]} onClick={() => submit(action)}>{soloColorNames[color][0]}</Button>;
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

  const DirectionIcon = view.direction === 1 ? RefreshCw : RefreshCcw;
  const table = <GameTable ref={board} onClickCapture={event => rememberCardOrigin(event.target)} aria-label="Mesa do Solo" data-testid="solo-table-scene" data-discard-count={view.discard.length}
    className="@container [container-name:table-2d_table-oval]">
    {header && <MatchHeader identity={header.identity} controls={header.controls}><TableHeading header={header} /></MatchHeader>}
    <div className={cn(
      "[--table-card-width:clamp(1.75rem,min(8.5vw,11dvh),3.25rem)] max-sm:[--table-card-width:clamp(2.375rem,13.5cqi,3.25rem)] @[66rem]/table-oval:[--table-card-width:clamp(3.25rem,min(5vw,11dvh),5.75rem)]",
      liveLayout && "pb-56 sm:pb-60 @[47rem]/table-oval:pb-0",
    )}>
      <OvalTable ref={playArea} className="@container" count={view.players.length} localSeat={viewerSeat} live={liveLayout}
        expandedSeatClassName="sm:[--table-card-width:clamp(2.25rem,min(8cqi,calc((100dvh-28rem)/6)),4.75rem)]"
        centerSpaceClassName="max-sm:[--table-card-width:clamp(2rem,10cqi,2.75rem)]"
        centerSpace={<><span className={cardShape} /><span className={cardShape} /></>}
        centerClassName="max-sm:[--table-card-width:clamp(2rem,10cqi,2.75rem)]"
        center={<div className="pointer-events-auto relative flex items-end justify-center gap-4">
          <div role="group" aria-label="Indicadores do Solo"
            className="pointer-events-none absolute inset-y-0 right-full mr-4 flex flex-col items-center justify-center gap-4">
            {view.activeColor && <span role="img" aria-label={`Cor ativa: ${soloColorNames[view.activeColor]}`}
              className={cn("size-8 rounded-sm", soloCardColors[view.activeColor])} />}
            <DirectionIcon role="img" aria-label={view.direction === 1 ? "Sentido horário" : "Sentido anti-horário"}
              className="size-8 text-foreground" />
            {view.penalty > 0 && <Badge variant="secondary" size="sm" className="tabular-nums">+{view.penalty}</Badge>}
          </div>
          <CardDeck count={view.deckCount} label={deckLabel} className={cardShape} onChoose={draw && (() => submit(draw))}>
            <SoloCardFaces />
            <span className="absolute inset-x-0 bottom-1 text-center text-xs font-semibold tabular-nums">{view.deckCount}</span>
          </CardDeck>
          <CardDiscard aria-label="Descarte" className={cn("rounded-lg bg-contrast/6", cardShape)}>
            {/* The last discard remains on the table while the new card is in flight. */}
            {underneath && view.move?.kind !== "deal" && <GameCard key={underneath.id} aria-hidden="true" className="absolute inset-0"><SoloCardFaces card={underneath.card} /></GameCard>}
            {top && <GameCard key={top.id} label={soloTableCardLabel(top.card)} data-table-card={top.id} className="absolute inset-0"><SoloCardFaces card={top.card} /></GameCard>}
          </CardDiscard>
        </div>}
        seat={seat => renderSeat(seat, false)}
      />
      {actionBar}
    </div>
    <TableMotionLayer />
  </GameTable>;

  if (!history) return table;
  const players = <section aria-label="Jogadores da mesa"
    className="max-h-[min(45dvh,23rem)] shrink-0 overflow-y-auto overscroll-contain rounded-panel bg-surface p-2" data-lenis-prevent>
    <ul className="space-y-1">
      {view.players.map((player, seat) => {
        const profile = playerProfile(participants, seat, player.name);
        const current = view.phase === "playing" && seat === view.turn;
        const target = !busy && targets.includes(seat);
        const identity = <><ProfileAvatar profile={profile} className={cn(
          view.players.length > 6 ? "size-7" : "size-9", "shrink-0", current && "ring-2 ring-brand",
        )} /><span className={cn("truncate text-sm font-medium", current && "text-brand")}>{player.name}</span></>;
        return <li key={seat} data-player-seat={seat} aria-current={current || undefined} className="relative flex min-w-0 items-center gap-2 rounded-panel p-2">
          {target ? <div className="flex min-w-0 flex-1 items-center gap-2">{identity}</div>
            : <ProfileLink profile={profile} className="flex min-w-0 flex-1 items-center gap-2">{identity}</ProfileLink>}
          <span className="shrink-0 text-xs tabular-nums text-muted">{player.handCount} {player.handCount === 1 ? "carta" : "cartas"}</span>
          {target && <PlayerTargetButton label={`Escolher ${player.name} na lista de jogadores`} selected={false} onChoose={() => chooseSeat(seat)} />}
        </li>;
      })}
    </ul>
  </section>;
  return <GameTableLayout aside={players} history={history}>{notice}{table}</GameTableLayout>;
}
