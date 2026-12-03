import { useRef, useState, type ComponentProps } from "react";
import { loveTokenGoal, type LoveView, type MatchParticipant } from "@croebet/shared";
import { CircleDot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { PlayerCounter } from "../player-counter";
import type { PlayerTargetSelection } from "../player-target-picker";
import { CardTable } from "../table-2d/card-table";
import {
  CardDeck, CardDiscard, CardFaces, CardHand, GameCard, GameToken, localCardSeatWidth, LocalCardHand,
  LocalPlayerSeat, PlayerSeat, TokenPile,
} from "../table-2d/components";
import { useCardMotion, type TableCardSnapshot } from "../table-2d/card-motion";
import type { TableMotionOptions } from "../table-2d/motion";
import { useTableState } from "../table-2d/use-table-state";
import { classic, modern, LoveCard } from "./love-card";
import { loveTableState } from "./table-model";

type Props = Pick<ComponentProps<typeof CardTable>, "header" | "actionBar" | "isReplay"> & {
  view: LoveView;
  viewer?: number;
  participants: MatchParticipant[];
  selected: number | null;
  labels: Record<number, string>;
  chosen: number[];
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

const shape = "aspect-[232/346] w-(--table-card-width)";
const artClass = "absolute inset-0 size-full rounded-none";

export function LoveTokenCount({ tokens, goal }: { tokens: number; goal: number }) {
  return <PlayerCounter icon={CircleDot} label="fichas de vitória">{tokens}/{goal}</PlayerCounter>;
}

export function LoveScene({ view, viewer, participants, selected, labels, chosen, onCard, nextRound,
  targeting, guesses, onGuess, actionBar, header, onAnimating, version, motion, isReplay, disabled }: Props) {
  const scope = `${motion.scope ?? ""}:${viewer ?? "public"}`;
  const model = useTableState(view, version, scope, loveTableState);
  const board = useRef<HTMLElement>(null);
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
  const captureCardOrigin = useCardMotion(board, version, scope, model.motions, motion, onAnimating, tokenMoves,
    !isReplay && view.log.length === 1);

  const names = view.mode === "classic" ? classic : modern;
  const back = <LoveCard mode={view.mode} className={artClass} decorative />;
  const faces = (value?: number) => <CardFaces back={back}
    front={value !== undefined && value >= 0 ? <LoveCard mode={view.mode} value={value} className={artClass} decorative /> : undefined} />;
  const staged = new Set(model.staging.map(card => card.id));

  function showCard(item: TableCardSnapshot, options?: {
    choose?: () => void; label?: string; local?: boolean; selected?: boolean; order?: number;
  }) {
    const hidden = item.hidden || item.value < 0;
    return <GameCard key={item.id} data-table-card={item.id} data-table-hidden={hidden || undefined}
      data-table-stacked={!options?.local || undefined} data-table-local-card={options?.local || undefined}
      data-table-selected={options?.selected || undefined} className={shape}
      label={options?.label ?? item.label ?? (hidden ? "Carta oculta" : `${item.value} · ${names[item.value]}`)}
      inHand={options?.local} stableHitbox={options?.local} onChoose={options?.choose} disabled={disabled} selected={options?.selected}>
      {faces(hidden ? undefined : item.value)}
      {options?.order !== undefined && <span className="absolute right-1 top-1 rounded bg-background px-1.5 text-xs font-semibold">{options.order}</span>}
    </GameCard>;
  }

  function renderSeat(seat: number, local: boolean) {
    const player = view.players[seat];
    const cards = model.hands[seat];
    const Seat = local ? LocalPlayerSeat : PlayerSeat;
    const Hand = local ? LocalCardHand : CardHand;
    return <Seat label="Cartas da sua vaga" regionClassName={cn(localCardSeatWidth, "w-full min-w-0 [--table-card-height:calc(var(--table-card-width)*346/232)]")}
      profile={playerProfile(participants, seat, player.name)} seat={seat} current={view.phase === "playing" && seat === view.turn}
      inactive={player.out} chosen={targeting?.selected === seat} targetLabel={`Escolher jogador ${player.name}`}
      choose={targeting?.seats.includes(seat) ? () => targeting.choose(seat) : undefined} number
      className="w-full" identityClassName="justify-center [contain:inline-size]"
      summary={<TokenPile anchor={`tokens:${seat}`} label={`${player.tokens} de ${tokenGoal} fichas para vencer`}
        className="flex items-center gap-1">
        <LoveTokenCount tokens={player.tokens} goal={tokenGoal} />
        <span className="sr-only @[47rem]/table-oval:not-sr-only @[47rem]/table-oval:flex @[47rem]/table-oval:gap-0.5">
          {Array.from({ length: tokenGoal }, (_, index) => <GameToken key={index}
            data-table-token={index < player.tokens ? "" : undefined}
            className={cn("size-2 rounded-full", index < player.tokens ? "bg-brand" : "bg-contrast/10")} />)}
        </span>
      </TokenPile>}>
      {(player.out || player.protected) && <Badge variant="secondary" size="sm">{player.out ? "Eliminado" : "Protegido"}</Badge>}
      {model.exposed[seat].length > 0 && <CardDiscard aria-label={`Descartes de ${player.name}`} anchor={`discard:${seat}`}
        className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg" data-lenis-prevent tabIndex={0}>
        <CardHand stacked className="w-max gap-0.5 p-0.5 [--table-card-width:clamp(1rem,5cqi,2.25rem)] [--table-stack-overlap:calc(var(--table-card-width)*0.54)]">
          {model.exposed[seat].map(item => showCard(item))}
        </CardHand>
      </CardDiscard>}
      <Hand data-table-anchor={`hand:${seat}`} data-lenis-prevent={local || undefined} aria-label={local ? "Sua mão" : `Cartas de ${player.name}`}
        stacked={!local} count={cards.length} className={local ? undefined : "min-h-4 max-w-full gap-0 [--table-stack-overlap:calc(var(--table-card-width)*0.56)]"}>
        {cards.map((item, index) => staged.has(item.id) ? null : showCard(item, local ? {
          choose: labels[index] && !guesses.length ? () => onCard(index) : undefined,
          label: !guesses.length ? labels[index] : undefined,
          local,
          selected: selected === index || chosen.includes(index),
          order: chosen.includes(index) ? chosen.indexOf(index) + 1 : undefined,
        } : undefined))}
      </Hand>
      {local && guesses.length > 0 && <CardHand crowded count={guesses.length} data-lenis-prevent aria-label="Palpites"
        className="justify-center-safe [--table-card-width:clamp(2.375rem,9vw,4rem)]">
        {guesses.map(guess => <GameCard key={guess.value} label={guess.label} disabled={disabled} onChoose={() => onGuess(guess.value)}
          className={cn(shape, "hover:z-20 focus-visible:z-20")}>{faces(guess.value)}</GameCard>)}
      </CardHand>}
    </Seat>;
  }

  return <CardTable board={board} header={header} isReplay={isReplay} actionBar={actionBar}
    hand={viewer === undefined ? undefined : renderSeat(viewer, true)}
    onClickCapture={event => captureCardOrigin(event.target)} aria-label="Mesa do Love Letter" data-testid="love-table-scene"
    data-choice={String(guesses.length > 0)} data-staging-count={model.staging.length}
    table={{
      count: view.players.length, localSeat: viewer,
      centerSpace: <><span className={shape} /><span className={shape} /></>,
      seat: seat => renderSeat(seat, false),
      center: <div className="pointer-events-auto grid max-w-full justify-items-center gap-2">
        <div className="flex items-center justify-center gap-2 sm:gap-4">
          <TokenPile anchor="token-supply" label="Fichas de vitória" className="grid size-6 place-items-center">
            <GameToken aria-hidden className="size-3.5 rounded-full bg-brand ring-2 ring-brand/30" />
          </TokenPile>
          <CardDeck count={view.deckCount} label={nextRound ? "Distribuir próxima rodada" : "Baralho"} className={shape} onChoose={nextRound}>
            {faces()}
            <span className="absolute inset-x-1 bottom-1 rounded bg-background/90 text-center text-xs font-semibold tabular-nums">{view.deckCount}</span>
          </CardDeck>
        </div>
        {view.removed.length > 0 && <CardDiscard anchor="removed" aria-label="Cartas fora da rodada"
          className="grid place-items-center gap-1 [--table-card-width:clamp(1.25rem,5cqi,2rem)]">
          <span className="whitespace-nowrap text-[0.625rem] text-muted">Fora da rodada</span>
          <CardHand className="gap-1">{view.removed.map((value, index) =>
            <GameCard key={index} label={`${value} · ${names[value]}`} className={shape}>{faces(value)}</GameCard>)}</CardHand>
        </CardDiscard>}
        {model.staging.length > 0 && <div role="group" aria-label="Revelação" data-table-anchor="reveal" className="flex items-center justify-center gap-1">
          {model.staging.map(item => showCard(item))}
        </div>}
      </div>,
    }} />;
}
