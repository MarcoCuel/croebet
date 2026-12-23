import { HatGlasses } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { type LoveView, type MatchParticipant } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import type { PlayerTargetSelection } from "../player-target-picker";
import { CardTable } from "../table-2d/card-table";
import {
  CardDeck, CardDiscard, CardFaces, CardHand, GameCard, LocalCardHand,
  LocalPlayerSeat, PlayerSeat, SeatSpeech, TableCoin, tableCoinPileOffsets, TokenPile,
} from "../table-2d/components";
import { useCardMotion, type TableCardSnapshot } from "../table-2d/card-motion";
import type { TableMotionOptions } from "../table-2d/motion";
import { useTableState } from "../table-2d/use-table-state";
import { classic, modern, LoveCard } from "./love-card";
import { useLoveSpeech } from "./use-love-speech";
import { loveTableState } from "./table-model";

type Props = Pick<ComponentProps<typeof CardTable>, "header" | "actionBar" | "isReplay" | "tableOnly"> & {
  view: LoveView;
  viewer?: number;
  participants: MatchParticipant[];
  selected: number | null;
  labels: Record<number, string>;
  onCard: (index: number) => void;
  nextRound?: () => void;
  targeting?: PlayerTargetSelection;
  guesses: { value: number; label: string }[];
  onGuess: (value: number) => void;
  onAnimating?: (busy: boolean) => void;
  version: number;
  motion: TableMotionOptions;
  disabled: boolean;
};

const shape = "aspect-[586/888] w-(--table-card-width) overflow-visible";
const coinArtwork = "/games/love-letter/coin.png";
const opponentCardWidth = "[--table-card-width:clamp(2rem,9cqi,2.75rem)] sm:[--table-card-width:clamp(2.5rem,5.6cqi,4.75rem)]";
const reserveSize = "h-12 w-10 shrink-0 sm:h-16 sm:w-16";

export function LoveTokenCount({ tokens, goal }: { tokens: number; goal: number }) {
  return <span role="img" aria-label={`${tokens} de ${goal} fichas para vencer`} className="isolate inline-flex shrink-0 items-center [&>*+*]:-ml-1">
    {Array.from({ length: goal }, (_, index) => <span key={index} aria-hidden="true" data-love-token={index < tokens ? "earned" : "missing"}
      className={cn("block size-4 rounded-full ring-1 ring-contrast/12", index < tokens ? "bg-quaternary" : "bg-contrast/6 backdrop-blur-md")} />)}
  </span>;
}

export function LoveScene({ view, viewer, participants, selected, labels, onCard, nextRound,
  targeting, guesses, onGuess, actionBar, header, onAnimating, version, motion, isReplay, tableOnly, disabled }: Props) {
  const scope = `${motion.scope ?? ""}:${viewer ?? "public"}`;
  const speeches = useLoveSpeech(view, version, scope);
  const model = useTableState(view, version, scope, loveTableState);
  const board = useRef<HTMLElement>(null);
  const tokenCounts = view.players.map(player => player.tokens);
  const [tokenSnapshot, setTokenSnapshot] = useState(() => ({ scope, version, counts: tokenCounts, gained: tokenCounts.map(() => 0) }));
  let gained = tokenSnapshot.gained;
  if (tokenSnapshot.scope !== scope || tokenSnapshot.version !== version) {
    gained = tokenCounts.map((count, seat) => tokenSnapshot.scope === scope && tokenSnapshot.version + 1 === version
      ? Math.max(0, count - tokenSnapshot.counts[seat]) : 0);
    setTokenSnapshot({ scope, version, counts: tokenCounts, gained });
  }
  const tokenMoves = gained.flatMap((count, seat) => count ? [{ from: "token-supply", to: `tokens:${seat}`, count }] : []);
  const captureCardOrigin = useCardMotion(board, version, scope, model.motions, motion, onAnimating, tokenMoves,
    !isReplay && view.log.length === 1);

  const names = view.mode === "classic" ? classic : modern;
  const back = <LoveCard mode={view.mode} fill decorative />;
  const faces = (value?: number) => <CardFaces back={back}
    front={value !== undefined && value >= 0 ? <LoveCard mode={view.mode} value={value} fill decorative /> : undefined} />;
  const staged = new Set(model.staging.map(card => card.id));

  function showCard(item: TableCardSnapshot, options?: {
    choose?: () => void; label?: string; local?: boolean; selected?: boolean;
  }) {
    const hidden = item.hidden || item.value < 0;
    return <GameCard key={item.id} data-table-card={item.id} data-table-hidden={hidden || undefined}
      data-table-local-card={options?.local || undefined}
      data-table-selected={options?.selected || undefined} className={shape}
      label={options?.label ?? item.label ?? (hidden ? "Carta oculta" : `${item.value} · ${names[item.value]}`)}
      inHand={options?.local} stableHitbox={options?.local} onChoose={options?.choose} disabled={disabled} selected={options?.selected}>
      {faces(hidden ? undefined : item.value)}
    </GameCard>;
  }

  function renderSeat(seat: number, local: boolean, compact = false) {
    const player = view.players[seat];
    const cards = model.hands[seat];
    const Seat = local ? LocalPlayerSeat : PlayerSeat;
    const Row = local ? LocalCardHand : CardHand;
    return <Seat label="Cartas da sua vaga" regionClassName="w-full min-w-0"
      profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
      speech={<SeatSpeech compact={compact}>{speeches.some(line => line.seat === seat) && speeches.filter(line => line.seat === seat).map(line => <span key={line.text} className="block"><span className="sr-only">{player.name}: </span>{line.text}</span>)}</SeatSpeech>}
      turnHighlight="seat" inactive={player.out} chosen={targeting?.selected === seat} targetLabel={`Escolher jogador ${player.name}`}
      choose={targeting?.seats.includes(seat) ? () => targeting.choose(seat) : undefined} number
      style={{ minWidth: `min(100%, ${local ? 12 : 10}rem)`, width: `calc(var(--table-card-width) * ${cards.length + (model.exposed[seat].length ? (model.exposed[seat].length + 1) / 2 : 0)} + ${2 + Math.max(0, cards.length - 1) * 0.5 + (model.exposed[seat].length && cards.length ? 1.5 : 0) + (player.tokens ? 2.75 : 0)}rem)` }}
      className={cn("mx-auto w-full max-w-full [--table-card-height:calc(var(--table-card-width)*888/586)]", local
        ? "[--table-card-width:clamp(3.5rem,min(16vw,14dvh),8rem)] sm:[--table-card-width:clamp(5.5rem,min(13vw,14dvh),8rem)]"
        : opponentCardWidth)}
      identityClassName="flex-wrap justify-center [&>div]:max-w-full [&>div]:shrink-0"
      identityBadge={<>
        {view.mode === "modern" && player.discard.includes(0) &&
          <HatGlasses role="img" aria-label="Espiã no descarte" className={cn("size-4 ml-2 shrink-0", player.out ? "text-muted" : "text-quaternary")} />}
        {(player.out || player.protected) && <Badge variant="secondary" size="sm" className={cn("shrink-0 whitespace-nowrap", !player.out && player.protected && "bg-secondary text-secondary-foreground")}>{player.out ? "Eliminado" : "Protegido"}</Badge>}
      </>}
      >
      <Row data-love-card-row data-lenis-prevent dir="rtl"
        role="group" aria-label={`Cartas na mesa de ${player.name}`} tabIndex={0}
        className={local ? undefined : "w-full max-w-full justify-center-safe overflow-x-auto overscroll-x-contain"}>
        <div dir="ltr" className="flex shrink-0 items-end">
          <TokenPile anchor={`tokens:${seat}`} aria-hidden="true"
            className={cn("block h-6 w-5 mr-2 sm:w-8 sm:mr-3", !player.tokens && "w-0 mr-0 sm:w-0 sm:mr-0")}>
            {Array.from({ length: player.tokens }, (_, index) => <TableCoin key={index} src={coinArtwork}
              data-table-token="" className="max-sm:w-5" style={{ bottom: 2 + index * 5 }} />)}
          </TokenPile>
          {model.exposed[seat].length > 0 && <CardDiscard aria-label={`Descartes de ${player.name}`} anchor={`discard:${seat}`}
            className={cn("flex shrink-0 [&>*+*]:-ml-[calc(var(--table-card-width)/2)]", cards.length > 0 && "mr-2 sm:mr-3")}>
            {model.exposed[seat].map(item => showCard(item))}
          </CardDiscard>}
          <CardHand data-table-anchor={`hand:${seat}`} aria-label={local ? "Sua mão" : `Cartas de ${player.name}`}
            className={cn("gap-1.5 sm:gap-2", model.exposed[seat].length > 0 && cards.some(card => !staged.has(card.id)) && "border-l border-contrast/15 pl-2 sm:pl-3")}>
            {cards.map((item, index) => staged.has(item.id) ? null :
              local && item.hidden ? <span key={item.id} aria-hidden="true" className={cn(shape, "invisible shrink-0")} /> :
              showCard(item, local ? {
              choose: labels[index] && !guesses.length ? () => onCard(index) : undefined,
              label: !guesses.length ? labels[index] : undefined,
              local,
              selected: selected === index,
            } : undefined))}
          </CardHand>
        </div>
      </Row>

    </Seat>;
  }

  return <CardTable board={board} header={header} isReplay={isReplay} tableOnly={tableOnly} actionBar={actionBar}
    hand={viewer === undefined ? undefined : renderSeat(viewer, true)}
    onClickCapture={event => captureCardOrigin(event.target)} aria-label="Mesa do Love Letter" data-testid="love-table-scene"
    data-choice={String(guesses.length > 0)} data-staging-count={model.staging.length}
    table={{
      count: view.players.length, localSeat: viewer, speechSpace: true,
      left: view.removed.length > 0 && <CardDiscard anchor="removed" aria-label="Cartas fora da rodada"
        className={cn("grid justify-items-center gap-2", opponentCardWidth)}>
        <Badge variant="secondary" className="backdrop-blur-md">Fora da rodada</Badge>
        <CardHand className="gap-2 mb-20">{view.removed.map((value, index) =>
          <GameCard key={index} label={`${value} · ${names[value]}`} className={shape}>{faces(value)}</GameCard>)}</CardHand>
      </CardDiscard>,
      centerSpace: <><span className={shape} /><span className={reserveSize} /></>,
      seat: (seat, compact) => renderSeat(seat, false, compact),
      center: <div className={cn("pointer-events-auto relative grid max-w-full justify-items-center gap-2 @[47rem]/table-oval:-translate-y-12",
        (guesses.length > 0 || model.staging.length > 0) && "z-20")}>
        <div className={cn("flex items-center justify-center gap-2 sm:gap-4", (model.staging.length > 0 || guesses.length > 0) && "invisible")} aria-hidden={model.staging.length > 0 || guesses.length > 0 || undefined}>
          <CardDeck count={view.deckCount} label={nextRound ? "Distribuir próxima rodada" : "Baralho"} className={shape} onChoose={nextRound}>
            {faces()}
          </CardDeck>
          <TokenPile anchor="token-supply" label="Fichas de vitória" className={cn("block", reserveSize)}>
            {tableCoinPileOffsets.map(([x, y]) => <TableCoin key={`${x},${y}`} src={coinArtwork} className="max-sm:w-4"
              style={{ left: `${x}%`, top: `${y}%` }} />)}
          </TokenPile>
        </div>
        {guesses.length > 0 && <div className="absolute inset-0 z-20 flex items-center justify-center">
          <CardHand role="group" aria-label="Palpites" className="w-max shrink-0 gap-0 [&>*+*]:-ml-[calc(var(--table-card-width)/2)] [--table-card-width:clamp(3rem,9cqi,6rem)]">
            {guesses.map((guess, index) => <GameCard key={guess.value} label={guess.label} disabled={disabled} onChoose={() => onGuess(guess.value)}
              className={cn(shape, "motion-safe:transition-[opacity,translate] motion-safe:duration-300 motion-safe:ease-out motion-safe:starting:opacity-0 motion-safe:starting:translate-y-4")}
              style={{ transitionDelay: `${index * 40}ms` }}>{faces(guess.value)}</GameCard>)}
          </CardHand>
        </div>}
        {model.staging.length > 0 && <div role="group" aria-label="Revelação" data-table-anchor="reveal" className="absolute inset-0 z-20 flex items-center justify-center gap-1">
          {model.staging.map(item => showCard(item))}
        </div>}
      </div>,
    }} />;
}
