"use client";

import type { GameRoom } from "@croebet/shared";
import { History, Trophy, RotateCcwClock, type LucideIcon, ChevronLeft } from "lucide-react";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { playerProfile } from "./player-name";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CroinIcon } from "@/components/shared/croin-icon";
import { cn } from "@/lib/utils";
export type ResultMetadata = Pick<Exclude<GameRoom, { status: "lobby" }>, "participants" | "entryAmount" | "potTotal" | "payouts" | "settlement" | "durationSeconds"> & { activeDurationSeconds?: number | null };
export type GameResultSummary = {
  round: number;
  teamWinner?: string;
  teams?: { name: string; remaining: number; winner: boolean }[];
  scoreLabel: string;
  scoreIcon?: LucideIcon;
  /** Overrides the standings heading; defaults to "Placar final". */
  standingsTitle?: string;
  /** Games ranked by elimination hide their points from the standings. */
  showScores?: boolean;
  players: { seat: number; name: string; score: number; roundScore?: number; winner: boolean; placement?: number }[];
};

export function resultDuration(seconds: number | null | undefined) {
  if (seconds == null) return "Indisponível";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  if (hours) return `${hours} h ${minutes.toString().padStart(2, "0")} min`;
  if (minutes) return `${minutes} min ${remaining.toString().padStart(2, "0")} s`;
  return `${remaining} s`;
}

export function GameResult({ result, match }: { result: GameResultSummary; match: ResultMetadata | null }) {
  const rankedByPlacement = result.players.every(player => player.placement !== undefined);
  const standings = [...result.players].sort(rankedByPlacement
    ? (a, b) => a.placement! - b.placement!
    : (a, b) => b.score - a.score);
  const winners = standings.filter(player => player.winner);
  const rank = (player: typeof standings[number]) => player.placement ?? standings.findIndex(person => person.score === player.score) + 1;
  const showScores = result.showScores !== false;
  const ScoreIcon = result.scoreIcon;
  const identity = (player: typeof standings[number]) => playerProfile(match?.participants ?? [], player.seat, player.name);
  return <>
    <DialogTitle>Resultado da partida</DialogTitle>
    <div className="my-4 grid justify-items-center gap-2 text-center">
      {!result.teams && <div className="flex flex-wrap justify-center gap-3">{winners.map(player => <div className="relative" key={player.seat}><ProfileLink profile={identity(player)} className="block" aria-label={player.name}><ProfileAvatar profile={identity(player)} className="size-16" /></ProfileLink><span className="pointer-events-none absolute -bottom-1 -left-1 grid size-6 place-items-center rounded-full bg-brand text-white"><Trophy className="size-3.5" aria-hidden="true" /></span></div>)}</div>}
      <DialogDescription className="text-lg text-foreground">{result.teams ? <strong>{result.teamWinner ? `${result.teamWinner} venceu a partida!` : "Partida encerrada."}</strong> : <><span className="font-semibold">{winners.map((player, index) => <span key={player.seat}>{index > 0 && " e "}<ProfileLink profile={identity(player)}>{player.name}</ProfileLink></span>)}</span> {winners.length > 1 ? "venceram a partida!" : "venceu a partida!"}</>}</DialogDescription>
    </div>
    <dl className={cn("grid grid-cols-2 divide-x divide-contrast/12 bg-contrast/6 rounded-2xl p-4 mb-4", !!match?.entryAmount && "grid-cols-3")}>
      <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="flex items-center gap-2 text-sm text-muted">Duração</dt><dd className="font-semibold tabular-nums">{resultDuration(match?.durationSeconds)}</dd></div>
      <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="flex items-center gap-2 text-sm text-muted">Rodadas</dt><dd className="font-semibold tabular-nums">{result.round}</dd></div>
      {!!match?.entryAmount && <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="text-sm text-muted">Prêmio</dt><dd className="flex items-center gap-2 font-semibold tabular-nums">{match.potTotal.toLocaleString("pt-BR")} <CroinIcon /></dd></div>}
    </dl>
    {match?.activeDurationSeconds != null && <p className="mt-2 text-center text-xs text-muted">Em reprodução: {resultDuration(match.activeDurationSeconds)} · pausas descontadas</p>}
    {result.teams ? <ul className="grid gap-2">{result.teams.map(team => <li key={team.name}
      className={cn("flex items-center justify-between rounded-lg px-3 py-2.5 text-sm", team.winner ? "bg-tertiary" : "bg-contrast/6")}>
        <span className="font-medium">{team.name}</span><span className="text-muted tabular-nums">{team.remaining} restantes</span>
      </li>)}</ul> : <ol aria-label="Classificação final" className="grid bg-contrast/6 rounded-xl overflow-hidden">
      {standings.map(player => {
        const payout = match?.payouts.find(item => item.seat === player.seat);
        const received = payout && !payout.house ? payout.amount : 0;
        const loss = match?.settlement === "paid" ? match.entryAmount - received : 0;
        const lossLabel = loss > 0 ? loss.toLocaleString("pt-BR") : null;
        return <li key={player.seat} className={cn("flex min-w-0 items-center gap-2 px-4 py-2 text-sm border-b border-contrast/6", player.winner ? "bg-selected" : "")}>
          <span className="w-5 shrink-0 text-xs text-muted tabular-nums">{rank(player)}º</span>
          <ProfileLink profile={identity(player)} className="flex min-w-0 flex-1 items-center gap-4">
            <ProfileAvatar profile={identity(player)} className="size-10" />
            <span data-profile-name className="min-w-0 break-words font-medium">{player.name}</span>
          </ProfileLink>
          <span className="flex shrink-0 justify-items-end gap-4">
            {showScores && (ScoreIcon ? <span role="img" aria-label={`${player.score} ${result.scoreLabel}`} title={`${player.score} ${result.scoreLabel}`}
              className="flex items-center gap-1 font-semibold tabular-nums"><ScoreIcon className="size-4" aria-hidden="true" />{player.score}</span>
              : <span className="font-semibold tabular-nums">{player.score} <span className="text-xs font-normal text-muted">{result.scoreLabel}</span></span>)}
            {showScores && player.roundScore !== undefined && <span role="img"
              aria-label={`${player.roundScore} na última rodada`} title={`${player.roundScore} na última rodada`}
              className="flex items-center gap-1 text-xs text-muted tabular-nums"><History className="size-4" aria-hidden="true" />{player.roundScore}</span>}
            {payout && <span className="flex items-center font-semibold gap-1 text-sm text-tertiary tabular-nums">+{payout.amount.toLocaleString("pt-BR")}{payout.house && " · Casa"} <CroinIcon size={14} /></span>}
            {lossLabel && <span role="img" aria-label={`Perdeu ${lossLabel} Croins`} className="flex items-center font-semibold gap-1 text-sm text-brand tabular-nums">−{lossLabel} <CroinIcon size={14} /></span>}
          </span>
        </li>;
      })}
    </ol>}
  </>;
}

export function GameResultActions({ leaving, onBackToLobby, onRematch, rematchLoading = false, onReplay, replayLoading = false }: {
  leaving: boolean;
  onBackToLobby: () => void;
  onRematch?: () => void;
  rematchLoading?: boolean;
  onReplay?: () => void;
  replayLoading?: boolean;
}) {
  return <div className={cn("gap-2", !onRematch ? "flex flex-wrap justify-end" : onReplay ? "grid grid-cols-2 sm:grid-cols-2" : "grid grid-cols-[minmax(0,1fr)_auto]")}>
    {onRematch && <Button disabled={leaving || replayLoading} loading={rematchLoading} onClick={onRematch} className="bg-quaternary text-white col-span-2">Propor revanche</Button>}
        <Button variant="secondary" disabled={leaving || rematchLoading || replayLoading} onClick={onBackToLobby}><ChevronLeft className="size-5" aria-hidden="true" />Voltar ao lobby</Button>
    {onReplay && <Button variant="secondary" disabled={rematchLoading} loading={replayLoading} onClick={onReplay}><RotateCcwClock className="size-5" aria-hidden="true" />Rever partida</Button>}
  </div>;
}
