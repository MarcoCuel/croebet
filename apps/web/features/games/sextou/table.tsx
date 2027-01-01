"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { sextouEndLabel, sextouHandSize, sextouViewSchema, type SextouAction, type SextouView } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { CroinIcon } from "@/components/shared/croin-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar, GameShortcutButton } from "../game-action-bar";
import { GameControls } from "../game-controls";
import { tableViewerSeat, type GameTableProps } from "../game-module";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import { CancellationNotice } from "../match-cancellation";
import { playerProfile } from "../player-name";
import { useGameActionBar } from "../use-game-action-bar";
import { useRemaining } from "../use-remaining";
import { useStoredFlag } from "../use-stored-flag";
import { SextouBoard } from "./board";
import { billsLabel } from "./card";

/** One command travels at a time. The latest choice waits here instead of being dropped. */
function useLatestCommand(busy: boolean, play: GameTableProps["play"]) {
  const waiting = useRef<SextouAction | null>(null);
  const flush = useEffectEvent(() => {
    if (busy || !waiting.current) return;
    const next = waiting.current;
    waiting.current = null;
    void play(next);
  });
  useEffect(() => { flush(); }, [busy]);
  return (action: SextouAction) => {
    if (busy) waiting.current = action;
    else void play(action);
  };
}

function Clock({ timer, live }: { timer: SextouView["timer"]; live: boolean }) {
  const remaining = useRemaining(timer, live);
  const seconds = Math.ceil(remaining / 1_000);
  return <div className="flex items-center gap-3">
    <div role="progressbar" aria-label="Tempo da etapa" aria-valuenow={Math.min(remaining, timer.duration)} aria-valuemax={timer.duration}
      className="h-1 flex-1 overflow-hidden rounded-full bg-contrast/12 text-brand">
      <div className="h-full rounded-full bg-current motion-safe:transition-[width]" style={{ width: `${Math.min(100, remaining / timer.duration * 100)}%` }} />
    </div>
    <span role="timer" aria-label="Tempo restante" className={cn("w-8 text-right text-sm font-semibold tabular-nums", seconds <= 5 && "text-brand")}>{seconds} s</span>
  </div>;
}

/** Says in words what the table is showing. */
function narration(state: SextouView) {
  const play = state.active === null ? undefined : state.plays[state.active];
  const name = play && state.players[play.seat].name;
  switch (state.phase) {
    case "choose": return "Todos escolhem uma carta";
    case "reveal": return "Cartas na mesa";
    case "pay": return `${name} jogou o ${play!.card}, baixo demais, e escolhe qual mesa pagar`;
    case "resolve": {
      if (play!.low) return `${name} jogou o ${play!.card} e pagou ${billsLabel(play!.paid)}`;
      if (play!.paid) return `${name} colocou a sexta carta e pagou ${billsLabel(play!.paid)}`;
      return `${name} joga ${play!.card}, depois do ${state.rows[play!.row!].at(-2)}`;
    }
    case "summary": return `Fim da rodada ${state.round}`;
    case "over": return "Fim da partida";
  }
}

export function SextouTable({ game, room, viewerId, busy, controls, exit, play, resultControl, replayControls, audio }: GameTableProps) {
  const state = sextouViewSchema.parse(room.state);
  const { participants } = room;
  const tableRef = useRef<HTMLElement>(null);
  const live = room.status === "playing" && !replayControls;
  const viewer = tableViewerSeat(room, viewerId);
  const seat = live && viewer !== undefined && state.players[viewer]?.kind === "human" ? viewer : undefined;
  const own = seat === undefined ? undefined : state.players[seat];
  const send = useLatestCommand(busy, play);
  const [hidden, setHidden] = useStoredFlag("croebet:sextou:hide-hand", false);
  const moment = `${state.round}:${state.turn}`;
  const [choice, setChoice] = useState<{ moment: string; card: number; confirm: boolean } | null>(null);

  const choosing = state.phase === "choose" && !!own;
  // The browser shows the choice right away; the server answer replaces it on the next turn.
  const mine = choosing && choice?.moment === moment ? choice : null;
  const pick = mine?.card ?? state.pick;
  const confirmed = mine?.confirm ?? own?.done ?? false;
  const turn = { seat: seat!, round: state.round, turn: state.turn };
  function choose(card: number, confirm: boolean) {
    setChoice({ moment, card, confirm });
    send({ type: "sextou-choose", ...turn, card, confirm });
  }
  const activePlay = state.active === null ? undefined : state.plays[state.active];
  const paying = state.phase === "pay" && seat !== undefined && activePlay?.seat === seat;
  const summary = state.phase === "summary", over = state.phase === "over";
  const timed = live && state.timer.duration > 0 && (state.phase === "choose" || state.phase === "pay" || summary);
  const canConfirm = choosing && !confirmed && pick !== null && !hidden;
  const canContinue = summary && !!own && !own.done;
  const ready = () => send({ type: "sextou-ready", ...turn });
  const { shortcuts: [primary] } = useGameActionBar("sextou", [{
    id: "confirm", label: summary ? "Próxima rodada" : "Jogar carta", defaultKey: "Enter",
    run: canConfirm ? () => choose(pick, true) : canContinue && !busy ? ready : undefined,
  }]);

  const pending = state.players.filter(player => player.kind === "human" && !player.done).length;
  const chosen = state.players.filter(player => player.done).length;
  const status = paying ? `Seu ${activePlay!.card} não cabe em nenhuma mesa. Escolha qual conta pagar.`
    : choosing ? hidden ? "Sua mão está escondida" : confirmed ? `Carta ${pick} confirmada. ${chosen} de ${state.players.length} prontos`
      : pick === null ? "Escolha uma carta" : undefined
    : summary && own?.done && pending ? "Aguardando jogadores" : undefined;

  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {room.potTotal > 0 && <Badge className="gap-1 tabular-nums"><CroinIcon />{room.potTotal.toLocaleString("pt-BR")}<span className="sr-only"> Croins no pote</span></Badge>}
    {room.development ? <Badge>Dev</Badge> : room.beta ? <Badge>Beta</Badge> : null}</>;
  const headerControls = <GameControls audio={audio} exit={exit} developmentControls={controls} />;
  const standings = state.players.map((player, index) => ({ player, index })).sort((a, b) => a.player.score - b.player.score);

  const players = <GamePlayersPanel label="Jogadores da mesa" role="region"
    className="@max-3xl/game-table:[&>ul]:grid @max-3xl/game-table:[&>ul]:grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] @max-3xl/game-table:[&>ul]:gap-1 @max-md/game-table:[&>ul>li:last-child:nth-child(odd)]:col-span-full">
    {state.players.map((player, index) => {
      const card = state.plays.find(item => item.seat === index)?.card;
      const acting = (state.phase === "resolve" || state.phase === "pay") && activePlay?.seat === index;
      const detail = state.phase === "choose" ? player.done ? "Pronto" : "Escolhendo"
        : state.phase === "resolve" || state.phase === "pay" ? `Joga ${card}` : summary ? player.kind === "human" && !player.done ? "Vendo o placar" : "Pronto" : undefined;
      return <GamePlayerRow key={index} seat={index} compact current={acting} bot={player.kind !== "human"}
        profile={playerProfile(participants, index, player.name)} detail={detail}
        avatarBadge={state.phase === "choose" && player.done && <span className="grid size-4 place-items-center rounded-full bg-tertiary text-tertiary-foreground motion-safe:animate-adedonha-pop">
          <Check className="size-3" aria-hidden="true" /></span>}
        summary={<span className="shrink-0 text-right text-sm font-semibold tabular-nums" aria-label={billsLabel(player.score)}>{player.score}
          {!over && !summary && player.roundScore > 0 && state.round > 1 && <span className="block text-xs font-normal text-muted">+{player.roundScore}</span>}</span>} />;
    })}
  </GamePlayersPanel>;

  return <GameTableLayout containedActions={!live} aside={players} history={state.log.toReversed().map(message => ({ message }))}>
    <section ref={tableRef} data-testid="sextou-table" className={cn("mx-auto flex w-full min-w-0 flex-col gap-3",
      live && "pb-[calc(var(--game-action-height,0px)+max(1rem,env(safe-area-inset-bottom)))]")}>
      <MatchHeader identity={identity} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div>
      </MatchHeader>
      <CancellationNotice match={room} />

      <header className="grid gap-2">
        {/* The space stays reserved so the cards keep their place between phases. */}
        {live && !over && <div className={cn(!timed && "invisible")}><Clock timer={state.timer} live={timed} /></div>}
        <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
          <p className="text-muted">Rodada {state.round}{state.end.startsWith("p") ? `, até ${sextouEndLabel(state.end)}` : ` de ${state.end.slice(1)}`}.
            {" "}{!over && !summary && `Jogada ${state.turn} de ${sextouHandSize}`}</p>
          {choosing && <Button type="button" variant="ghost" size="sm" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
            {hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}{hidden ? "Mostrar mão" : "Esconder mão"}
          </Button>}
        </div>
        <p role="status" className="flex min-h-12 items-end font-semibold wrap-anywhere sm:min-h-6">{narration(state)}</p>
      </header>

      {summary || over ? <ol aria-label={over ? "Placar final" : "Placar da rodada"} className="mx-auto w-full max-w-2xl divide-y divide-contrast/10 overflow-hidden rounded-panel bg-surface">
        {standings.map(({ player, index }) => {
          const rank = 1 + standings.filter(item => item.player.score < player.score).length;
          return <li key={index} className={cn("flex min-w-0 items-center gap-4 px-3 py-3", rank === 1 && "bg-tertiary/12")}>
            <span className="w-6 shrink-0 text-xs text-muted tabular-nums">{rank}º</span>
            <ProfileAvatar profile={playerProfile(participants, index, player.name)} size="md" className="shrink-0" />
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{player.name}</span>
            <span className="shrink-0 text-right tabular-nums"><span className="block font-semibold">{billsLabel(player.score)}</span>
              <span className="text-xs text-muted">+{player.roundScore} na rodada</span></span>
          </li>;
        })}
      </ol> : <SextouBoard state={state} participants={participants} seat={seat} pick={pick} hidden={hidden && !paying}
        disabled={busy && paying} onPick={choosing ? card => choose(card, false) : undefined}
        onPay={row => send({ type: "sextou-pay", ...turn, row })} />}

      {replayControls ? <GameActionBar contained>{replayControls}</GameActionBar>
        : over || room.status !== "playing" ? resultControl && <GameActionBar contained>{resultControl}</GameActionBar>
        : (status || canConfirm || canContinue) && <GameActionBar anchor={tableRef} reserveSpace inlineStatus status={status}>
          {canConfirm && <GameShortcutButton label={`Jogar ${pick}`} shortcut={primary.key} onClick={() => choose(pick, true)} />}
          {choosing && confirmed && !hidden && pick !== null && <Button variant="secondary" onClick={() => choose(pick, false)}>Trocar carta</Button>}
          {canContinue && <GameShortcutButton label="Próxima rodada" shortcut={primary.key} variant="tertiary" disabled={busy} onClick={ready} />}
        </GameActionBar>}
    </section>
  </GameTableLayout>;
}
