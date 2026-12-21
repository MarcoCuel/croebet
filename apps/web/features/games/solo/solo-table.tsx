"use client";
import Image from "next/image";
import { playerProfile } from "../player-name";
import { Fragment, useRef, useState, type ReactNode } from "react";
import { soloCardLabel, soloColorNames, soloColors, type SoloAction, type SoloView, type MatchParticipant } from "@croebet/shared";
import { Layers, PlayingCardsFan, RefreshCcw, RefreshCw, Target, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CardDeck, CardDiscard, CardHand, GameCard, localCardSeatWidth, LocalCardHand, LocalPlayerSeat, PlayerSeat, SeatSpeech, type TableHeader } from "../table-2d/components";
import { CardTable } from "../table-2d/card-table";
import { useSoloTableMotion } from "./solo-table-motion";
import { GameTableLayout } from "../game-table-layout";
import type { GameHistoryEntry } from "../game-history";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { useTableState } from "../table-2d/use-table-state";
import type { TableMotionOptions } from "../table-2d/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { shortcutLabel, useGameActionBar } from "../use-game-action-bar";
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
  tableOnly?: boolean;
};

function SoloDirectionArrows({ direction }: { direction: SoloView["direction"] }) {
  const corners = [
    { position: "top-[12%] left-[12%]", rotation: 0 },
    { position: "top-[12%] right-[12%]", rotation: 90 },
    { position: "bottom-[12%] right-[12%]", rotation: 180 },
    { position: "bottom-[12%] left-[12%]", rotation: 270 },
  ];
  return <div role="img" aria-label={direction === 1 ? "Sentido horário das jogadas na mesa" : "Sentido anti-horário das jogadas na mesa"}
    data-solo-direction={direction} className="pointer-events-none absolute inset-0">
    {corners.map(({ position, rotation }) => <Image key={position} src="/games/solo/arrow.svg" alt="" width={56} height={56} unoptimized draggable={false}
      data-solo-direction-arrow className={cn("absolute size-[clamp(1.5rem,5cqi,3.5rem)] object-contain opacity-6 [[data-theme=light]_&]:brightness-0", position)}
      style={{ transform: direction === 1 ? `rotate(${rotation}deg)` : `rotate(${rotation - 90}deg) scaleX(-1)` }} />)}
  </div>;
}

function SoloPlayerSummary({ mode, player, className }: {
  mode: SoloView["mode"];
  player: SoloView["players"][number];
  className?: string;
}) {
  const label = player.handCount === 1 ? "carta" : "cartas";
  return <span className={cn("inline-flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums", className)}>
    {mode !== "single" && <span className="font-medium text-tertiary" title={`${player.points} pontos de penalidade`}>
      {player.points}<span className="sr-only"> pontos de penalidade</span>
    </span>}
    {player.handCount === 1 ? <Badge size="sm" className="bg-secondary text-secondary-foreground" title="1 carta">SOLO</Badge> : <span className="inline-flex items-center gap-1 text-muted" title={`${player.handCount} ${label}`}>
      <PlayingCardsFan className="size-4" aria-hidden="true" />
      <span>{player.handCount}<span className="sr-only"> {label}</span></span>
    </span>}
  </span>;
}

export function SoloTable({ state: view, busy, play, viewerSeat, participants, header, history, notice,
  replayControls, resultControl, onAnimating, version, motion = {}, isReplay = false, tableOnly = false }: Props) {
  const scope = `${motion.scope ?? ""}:${viewerSeat ?? "public"}`;
  const state = useTableState(view, version, scope, soloTableState);
  const board = useRef<HTMLElement>(null);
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

  const legal = isReplay || tableOnly || viewerSeat === undefined ? [] : view.legalActions;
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
  const drawnCardId = view.drawnCardId;
  const canPlayDrawnCard = pass && !selected && drawnCardId !== undefined && playableCards.has(drawnCardId);
  const call = actions.find(action => action.type === "solo-call");
  const next = actions.find(action => action.type === "solo-next");
  const playerLabel = (seat: number) => <GameActionPlayer profile={playerProfile(participants, seat, view.players[seat].name)} />;
  const status = view.phase === "over" ? <>Vitória: {view.winners.map((seat, index) => <Fragment key={seat}>{index > 0 && ", "}{playerLabel(seat)}</Fragment>)}</>
    : view.phase === "summary" ? "Rodada encerrada"
    : colorActions.length ? "Escolha a cor"
    : targets.length ? "Escolha com quem trocar a mão"
    : viewerSeat === view.turn ? view.penalty ? `Compre ${view.penalty} cartas ou acumule a penalidade` : view.drawn ? "Sua vez" : "Escolha uma carta ou compre"
    : <>Vez de {playerLabel(view.turn)}</>;

  const actionBarSettings = useGameActionBar("solo", [
    { id: "draw", label: "Comprar", defaultKey: "Enter", run: !replayControls && draw ? () => submit(draw) : undefined },
    { id: "pass", label: "Passar", run: !replayControls && pass ? () => submit(pass) : undefined },
    ...soloColors.map((color, index) => {
      const action = colorActions.find(option => option.color === color);
      return { id: `color-${color}`, label: `Escolher ${soloColorNames[color].toLowerCase()}`, defaultKey: String(index + 1),
        run: !replayControls && !busy && action ? () => submit(action) : undefined };
    }),
  ]);
  const [drawShortcut, passShortcut] = actionBarSettings.shortcuts.map(shortcut => shortcut.key);
  const top = state.discard.at(-1);
  const underneath = state.discard.at(-2);
  const nextDirection = view.direction === 1 ? -1 : 1;
  const underneathDirection = top?.card?.kind === "reverse" && !view.players.some(player => player.handCount === 0)
    ? nextDirection : view.direction;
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
    const Hand = local ? LocalCardHand : CardHand;
    return <Seat label="Cartas da sua vaga" regionClassName={cn(localCardSeatWidth, "w-full min-w-0 [--table-card-height:calc(var(--table-card-width)*888/586)]")}
      profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
      turnHighlight="seat" className={cn("mx-auto w-full max-w-full", !local && (revealedOpponent
        ? "[--solo-seat-step:0.44]"
        : "[--solo-seat-step:0.18] max-sm:[--solo-seat-step:0.12]"))}
      style={local ? {
        minWidth: `min(100%, max(10rem, calc(var(--table-card-width) * ${visible.length} + ${2 + Math.max(0, visible.length - 1) * 0.4}rem)))`,
        width: "max-content",
      } : {
        minWidth: `min(100%, calc(var(--table-card-width) * (1 + ${Math.max(0, visible.length - 1)} * var(--solo-seat-step)) + 1rem))`,
        width: "max-content",
      }}
      fullName identityClassName="justify-center [&>div]:shrink-0"
      targetLabel={`Escolher jogador ${player.name}`} choose={!busy && targets.includes(seat) ? () => chooseSeat(seat) : undefined} number
      speech={announcement === seat && <SeatSpeech compact>Solo!</SeatSpeech>}
      summary={<SoloPlayerSummary mode={view.mode} player={player} className="ml-2 text-sm" />}>
      <Hand data-table-anchor={`hand:${seat}`} data-table-live-hand={local && !isReplay ? "" : undefined}
        onKeyDownCapture={event => {
          if (!local || replayControls || !draw || drawShortcut !== "Enter" || event.key !== "Enter"
            || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.repeat) submit(draw);
        }}
        data-lenis-prevent={local || revealedOpponent || undefined} tabIndex={revealedOpponent ? 0 : undefined}
        aria-label={local ? "Sua mão" : `Cartas de ${player.name}`} crowded={local} stacked={!local} count={visible.length}
        className={local ? undefined : cn("min-h-9 max-w-full gap-0",
            revealedOpponent
              ? "justify-center-safe overflow-x-auto overscroll-x-contain [--table-stack-overlap:calc(var(--table-card-width)*0.56)]"
              : "[--table-stack-overlap:calc(var(--table-card-width)*0.82)] max-sm:[--table-stack-overlap:calc(var(--table-card-width)*0.88)]")}>
        {visible.map(item => {
          const card = item.card;
          const playable = local && card && playableCards.has(card.id);
          const label = playable ? `${labelPrefix} ${soloCardLabel(card)}` : soloTableCardLabel(card);
          return <GameCard key={item.id} label={label}
            inHand={local} stableHitbox={local} onChoose={local && !isReplay && !tableOnly && card ? () => choose(card.id) : undefined} selected={local && card?.id === selected}
            data-table-card={item.id} data-table-stacked={!local || undefined} data-table-hidden={item.hidden || undefined}
            className={cn(cardShape, player.handCount === 1 && (local
              ? "[&>[data-table-hand-face]]:ring-2 [&>[data-table-hand-face]]:ring-secondary [&>[data-table-hand-face]]:shadow-[0_0_1rem] [&>[data-table-hand-face]]:shadow-secondary/50"
              : "ring-2 ring-secondary shadow-[0_0_1rem] shadow-secondary/50"))}>
            <SoloCardFaces card={card} reverseDirection={nextDirection} />
          </GameCard>;
        })}
      </Hand>
    </Seat>;
  }

  const localHand = viewerSeat === undefined ? undefined : renderSeat(viewerSeat, true);
  const actionBar = isReplay && !replayControls ? undefined : {
    wide: !!replayControls, inlineStatus: !!resultControl, status,
    settings: replayControls || resultControl ? undefined : actionBarSettings,
    children: replayControls ?? resultControl ?? <>
      {colorActions.length > 0 && <div className="flex gap-2">
        {soloColors.map((color, index) => {
          const action = colorActions.find(option => option.color === color);
          const shortcut = actionBarSettings.shortcuts[index + 2].key;
          return action && <Button key={color} size="icon" variant="flat" disabled={busy} aria-label={`Escolher ${soloColorNames[color].toLowerCase()}`}
            aria-keyshortcuts={shortcut} className={soloCardColors[color]} onClick={() => submit(action)}>{shortcut ? shortcutLabel(shortcut) : index + 1}</Button>;
        })}
      </div>}
      {selected && <Button size="icon" variant="secondary" aria-label="Cancelar escolha" onClick={() => setSelected(null)}><X className="size-4" /></Button>}
      {pass && <GameShortcutButton label="Passar" shortcut={passShortcut} variant="secondary" onClick={() => submit(pass)} />}
      {canPlayDrawnCard && <GameShortcutButton label="Jogar carta" onClick={() => choose(drawnCardId)} />}
      {draw && <GameShortcutButton className={view.penalty ? undefined : "min-w-24"} label={view.penalty ? `Comprar ${view.penalty}` : "Comprar"} shortcut={drawShortcut} onClick={() => submit(draw)} />}
      {next && <Button size="sm" onClick={() => submit(next)}>Próxima rodada</Button>}
      {call ? <Button size="sm" onClick={() => submit(call)}>Solo</Button> : hand.length === 2 && plays.length > 0 &&
        <Button disabled={busy} className={announce ? "bg-secondary" : "bg-contrast/12"} aria-pressed={announce} onClick={() => setAnnounce(!announce)}>Solo</Button>}
    </>,
  };

  const DirectionIcon = view.direction === 1 ? RefreshCw : RefreshCcw;
  const roundLimit = view.mode === "rounds3" ? 3 : view.mode === "rounds4" ? 4 : null;
  const pointsLimit = view.mode.startsWith("points") ? view.mode.slice("points".length) : null;
  const completedRounds = view.round - (view.phase === "playing" ? 1 : 0);
  const progress = roundLimit ? {
    icon: Layers, label: `${completedRounds} de ${roundLimit} rodadas concluídas`, value: `${completedRounds}/${roundLimit}`,
  } : pointsLimit ? {
    icon: Target, label: `Limite da partida: ${pointsLimit} pontos`, value: pointsLimit,
  } : null;
  const table = <CardTable board={board} header={header} isReplay={isReplay} tableOnly={tableOnly} hand={localHand} actionBar={actionBar}
    onClickCapture={event => rememberCardOrigin(event.target)} aria-label="Mesa do Solo" data-testid="solo-table-scene" data-discard-count={view.discard.length}
    table={{
      count: view.players.length, localSeat: viewerSeat,
      centerSpace: <><span className={cardShape} /><span className={cardShape} /></>,
      center: <><SoloDirectionArrows direction={view.direction} /><div className="pointer-events-auto relative flex items-end justify-center gap-4">
          <div role="group" aria-label="Indicadores do Solo"
            className="pointer-events-none absolute inset-y-0 right-full mr-4 flex flex-col items-center justify-center gap-4">
            {view.activeColor && <span role="img" aria-label={`Cor ativa: ${soloColorNames[view.activeColor]}`}
              className={cn("size-10 rounded-xl border-4 border-white", soloCardColors[view.activeColor])} />}
            <DirectionIcon role="img" aria-label={view.direction === 1 ? "Sentido horário" : "Sentido anti-horário"}
              className="size-8 text-foreground" />
            {view.penalty > 0 && <Badge variant="secondary" size="sm" className="tabular-nums">+{view.penalty}</Badge>}
          </div>
          <CardDeck count={view.deckCount} label={deckLabel} className={cardShape} onChoose={draw && (() => submit(draw))}>
            <SoloCardFaces />
          </CardDeck>
          <CardDiscard aria-label="Descarte" className={cn("rounded-lg bg-contrast/6", cardShape)}>
            {/* The last discard remains on the table while the new card is in flight. */}
            {underneath && view.move?.kind !== "deal" && <GameCard key={underneath.id} aria-hidden="true" className="absolute inset-0"><SoloCardFaces card={underneath.card} reverseDirection={underneathDirection} /></GameCard>}
            {top && <GameCard key={top.id} label={soloTableCardLabel(top.card)} data-table-card={top.id} className="absolute inset-0"><SoloCardFaces card={top.card} reverseDirection={view.direction} /></GameCard>}
          </CardDiscard>
          {progress && <span role="img" aria-label={progress.label} title={progress.label}
            className="absolute top-1/2 left-full ml-4 inline-flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap text-sm tabular-nums text-muted">
            <progress.icon className="size-4" aria-hidden="true" />{progress.value}
          </span>}
        </div></>,
      seat: seat => renderSeat(seat, false),
    }} />;

  if (tableOnly || !history) return table;
  const targeting = !busy && targets.length ? { seats: targets, selected: null, choose: chooseSeat } : undefined;
  const players = <GamePlayersPanel>
    {view.players.map((player, seat) => <GamePlayerRow fullName key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
      current={view.phase === "playing" && seat === view.turn} compact={view.players.length > 6} targeting={targeting}
      summary={<SoloPlayerSummary mode={view.mode} player={player} className="text-xs" />} />)}
  </GamePlayersPanel>;
  return <GameTableLayout aside={players} history={history}>{notice}{table}</GameTableLayout>;
}
