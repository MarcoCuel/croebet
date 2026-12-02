import { useRef, useState, type ReactNode } from "react";
import { loveTokenGoal, type LoveView, type MatchParticipant } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { CardTable } from "../table-2d/card-table";
import { CardDeck, CardDiscard, CardFaces, CardHand, GameCard, GameToken, PlayerSeat, TokenPile, type TableHeader } from "../table-2d/components";
import { useCardMotion, type TableCardSnapshot } from "../table-2d/card-motion";
import type { TableMotionOptions } from "../table-2d/motion";
import { PileAdjustments, usePileAdjustments } from "../table-2d/pile-adjustments";
import { useTableState } from "../table-2d/use-table-state";
import { classic, modern, LoveCard } from "./love-card";
import { loveTableState } from "./table-model";

type Props = {
  view: LoveView;
  viewer?: number;
  participants: MatchParticipant[];
  selected: number | null;
  target: number | null;
  labels: Record<number, string>;
  chosen: number[];
  onCard: (index: number) => void;
  onDraw: () => void;
  onSeat: (seat: number) => void;
  canDraw: boolean;
  deckLabel: string;
  eligible: number[];
  guesses: { value: number; label: string }[];
  onGuess: (value: number) => void;
  actions: ReactNode;
  header?: TableHeader;
  onAnimating?: (busy: boolean) => void;
  version: number;
  motion: TableMotionOptions;
  isReplay: boolean;
  disabled: boolean;
};

const shape = "aspect-[232/346] w-(--table-card-width)";
const artClass = "absolute inset-0 size-full rounded-none";

export function LoveScene({ view, viewer, participants, selected, target, labels, chosen, onCard, onDraw, onSeat, canDraw,
  deckLabel, eligible, guesses, onGuess, actions, header, onAnimating, version, motion, isReplay, disabled }: Props) {
  const scope = `${motion.scope ?? ""}:${viewer ?? "public"}`;
  const model = useTableState(view, version, scope, loveTableState);
  const board = useRef<HTMLElement>(null);
  const piles = usePileAdjustments();
  const tokenCounts = view.players.map(player => player.tokens);
  const tokenGoal = loveTokenGoal(view.mode, view.players.length);
  const [tokenSnapshot, setTokenSnapshot] = useState(() => ({ scope, version, counts: tokenCounts, gained: tokenCounts.map(() => 0) }));
  let gained = tokenSnapshot.gained;
  if (tokenSnapshot.scope !== scope || tokenSnapshot.version !== version) {
    gained = tokenCounts.map((count, seat) => tokenSnapshot.scope === scope && tokenSnapshot.version + 1 === version
      ? Math.max(0, count - tokenSnapshot.counts[seat]) : 0);
    setTokenSnapshot({ scope, version, counts: tokenCounts, gained });
  }
  const tokenMoves = gained.flatMap((count, seat) => count ? [{ from: "token-supply", to: `tokens:${seat}`, count }] : []);
  useCardMotion(board, version, scope, model.motions, motion, onAnimating, tokenMoves, !isReplay && view.log.length === 1);

  const names = view.mode === "classic" ? classic : modern;
  const back = <LoveCard mode={view.mode} className={artClass} decorative />;
  const faces = (value?: number) => <CardFaces back={back}
    front={value !== undefined && value >= 0 ? <LoveCard mode={view.mode} value={value} className={artClass} decorative /> : undefined} />;
  const staged = new Set(model.staging.map(card => card.id));

  function showCard(item: TableCardSnapshot, onChoose?: () => void, label?: string, active?: boolean, rank?: number) {
    const hidden = item.hidden || item.value < 0;
    return <GameCard key={item.id} data-table-card={item.id} data-table-hidden={hidden || undefined} className={shape}
      label={label ?? item.label ?? (hidden ? "Carta oculta" : `${item.value} · ${names[item.value]}`)} onChoose={onChoose} disabled={disabled} selected={active}>
      {faces(hidden ? undefined : item.value)}
      {rank !== undefined && <span className="absolute right-1 top-1 rounded bg-background px-1.5 text-xs font-semibold">{rank}</span>}
    </GameCard>;
  }

  return <CardTable board={board} label="Mesa do Love Letter" count={view.players.length} localSeat={viewer}
    data-testid="love-table-scene" data-hand-layout="spread" data-choice={String(guesses.length > 0)}
    data-staging-count={model.staging.length} header={header} actions={actions}
    status={!isReplay && <PileAdjustments settings={piles} disabled={disabled} />}
    center={<div className="grid max-w-full justify-items-center gap-2 [--table-card-width:clamp(2.375rem,8cqi,5.25rem)]">
      <div className="flex items-center justify-center gap-2 sm:gap-3">
        <CardDeck style={piles.style("deck")} count={view.deckCount} label={deckLabel} className={shape} onChoose={canDraw ? onDraw : undefined}>
          {faces()}
          <span className="absolute inset-x-1 bottom-1 rounded bg-background/90 text-center text-xs font-semibold tabular-nums">{view.deckCount}</span>
        </CardDeck>
        <TokenPile anchor="token-supply" label="Fichas de vitória" className="grid size-6 place-items-center">
          <GameToken aria-hidden className="size-3.5 rounded-full bg-brand ring-2 ring-brand/30" />
        </TokenPile>
      </div>
      {view.removed.length > 0 && <CardDiscard anchor="removed" aria-label="Cartas fora da rodada"
        className="grid place-items-center gap-1 [--table-card-width:clamp(1.25rem,5cqi,2rem)]">
        <span className="whitespace-nowrap text-[0.625rem] text-muted">Fora da rodada</span>
        <CardHand className="gap-1">{view.removed.map((value, index) =>
          <GameCard key={index} label={`${value} · ${names[value]}`} className={shape}>{faces(value)}</GameCard>)}</CardHand>
      </CardDiscard>}
      {model.staging.length > 0 && <div style={piles.style("discard")} role="group" aria-label="Revelação" data-table-anchor="reveal" className="flex items-center justify-center gap-1">
        {model.staging.map(item => showCard(item))}
      </div>}
    </div>}
    seat={(seat, local) => {
      const player = view.players[seat];
      const cards = model.hands[seat];
      return <PlayerSeat profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
        inactive={player.out} chosen={target === seat} targetLabel={`Escolher jogador ${player.name}`} choose={eligible.includes(seat) ? () => onSeat(seat) : undefined} number
        className={cn("w-full rounded-panel bg-surface/65", local ? "max-w-full [--table-card-width:clamp(3.75rem,14cqi,6rem)]" : "max-w-48 [--table-card-width:clamp(1.45rem,5.75cqi,3.125rem)]")}
        summary={<span className="flex items-center gap-1 text-xs">
          {player.out ? <Badge variant="secondary" size="sm">Eliminado</Badge> : player.protected && <Badge variant="secondary" size="sm">Protegido</Badge>}
          <TokenPile anchor={`tokens:${seat}`} label={`${player.tokens} de ${tokenGoal} fichas para vencer`} className="flex flex-wrap items-center justify-end gap-0.5 tabular-nums">
            {Array.from({ length: tokenGoal }, (_, index) => <GameToken key={index} data-table-token={index < player.tokens ? "" : undefined}
              className={cn("size-2 rounded-full max-sm:[&~span[data-table-token]]:hidden", index < player.tokens ? "bg-brand" : "bg-contrast/10")} />)}
            <span>{player.tokens}/{tokenGoal}</span>
          </TokenPile>
        </span>}>
        <div className="grid w-full min-w-0 justify-items-center gap-1">
          {model.exposed[seat].length > 0 && <CardDiscard aria-label={`Descartes de ${player.name}`} anchor={`discard:${seat}`} style={piles.style("discard")}
            className="flex max-w-full justify-start overflow-auto rounded-lg p-1 [--table-card-width:clamp(1rem,5cqi,2.25rem)] [&>*+*]:-ml-[calc(var(--table-card-width)*0.54)]" data-lenis-prevent>
            {model.exposed[seat].map(item => showCard(item))}
          </CardDiscard>}
          <CardHand data-table-anchor={`hand:${seat}`} aria-label={local ? "Sua mão" : `Cartas de ${player.name}`} className="min-h-4 max-w-full gap-1">
            {cards.map((item, index) => staged.has(item.id) ? null : showCard(item,
              local && labels[index] && !guesses.length ? () => onCard(index) : undefined,
              local && !guesses.length ? labels[index] : undefined, local && (item.value === selected || chosen.includes(index)),
              local && chosen.includes(index) ? chosen.indexOf(index) + 1 : undefined))}
          </CardHand>
          {local && guesses.length > 0 && <CardHand crowded count={guesses.length} data-lenis-prevent aria-label="Palpites">
            {guesses.map(guess => <GameCard key={guess.value} label={guess.label} disabled={disabled} onChoose={() => onGuess(guess.value)} className={shape}>{faces(guess.value)}</GameCard>)}
          </CardHand>}
        </div>
      </PlayerSeat>;
    }} />;
}
