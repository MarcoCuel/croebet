"use client";

import type { GameRoom } from "@croebet/shared";
import { History, Trophy, RotateCcw, type LucideIcon } from "lucide-react";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { playerProfile } from "./player-name";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CroinIcon } from "@/components/shared/croin-icon";
import { cn } from "@/lib/utils";
export type ResultMetadata = Pick<Exclude<GameRoom, { status: "lobby" }>, "participants" | "entryAmount" | "potTotal" | "payouts" | "durationSeconds"> & { activeDurationSeconds?: number | null };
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
    <div className="my-6 grid justify-items-center gap-4 text-center">
      {!result.teams && <div className="flex flex-wrap justify-center gap-3">{winners.map(player => <div className="relative" key={player.seat}><ProfileLink profile={identity(player)} className="block" aria-label={player.name}><ProfileAvatar profile={identity(player)} className="size-16" /></ProfileLink><span className="pointer-events-none absolute -bottom-1 -left-1 grid size-6 place-items-center rounded-full bg-brand text-white"><Trophy className="size-3.5" aria-hidden="true" /></span></div>)}</div>}
      <DialogDescription className="text-lg text-foreground">{result.teams ? <strong>{result.teamWinner ? `${result.teamWinner} venceu a partida!` : "Partida encerrada."}</strong> : <><span className="font-semibold">{winners.map((player, index) => <span key={player.seat}>{index > 0 && " e "}<ProfileLink profile={identity(player)}>{player.name}</ProfileLink></span>)}</span> {winners.length > 1 ? "venceram a partida!" : "venceu a partida!"}</>}</DialogDescription>
    </div>
    <dl className={cn("grid grid-cols-2 divide-x divide-contrast/6 rounded-lg bg-contrast/6 py-3", !!match?.entryAmount && "grid-cols-3")}>
      <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="flex items-center gap-2 text-xs text-muted">Duração</dt><dd className="text-sm font-semibold tabular-nums">{resultDuration(match?.durationSeconds)}</dd></div>
      <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="flex items-center gap-2 text-xs text-muted">Rodadas</dt><dd className="text-sm font-semibold tabular-nums">{result.round}</dd></div>
      {!!match?.entryAmount && <div className="grid content-start justify-items-center gap-1 px-2 text-center"><dt className="text-xs text-muted">Prêmio (Pote)</dt><dd className="flex items-center gap-2 text-sm font-semibold tabular-nums"><CroinIcon className="size-4 text-[0.625rem]" />{match.potTotal.toLocaleString("pt-BR")}</dd></div>}
    </dl>
    {match?.activeDurationSeconds != null && <p className="mt-2 text-center text-xs text-muted">Em reprodução: {resultDuration(match.activeDurationSeconds)} · pausas descontadas</p>}
    <h2 className="mt-5 mb-3 text-sm font-semibold">{result.standingsTitle ?? "Placar final"}</h2>
    {result.teams ? <ul className="grid gap-2">{result.teams.map(team => <li key={team.name}
      className={cn("flex items-center justify-between rounded-lg px-3 py-2.5 text-sm", team.winner ? "bg-selected" : "bg-contrast/6")}>
        <span className="font-medium">{team.name}</span><span className="text-muted tabular-nums">{team.remaining} restantes</span>
      </li>)}</ul> : <ol aria-label="Classificação final" className="grid gap-2">
      {standings.map(player => {
        const payout = match?.payouts.find(item => item.seat === player.seat);
        return <li key={player.seat} className={cn("flex min-w-0 items-center gap-4 rounded-lg px-3 py-2.5 text-sm", player.winner ? "bg-selected" : "bg-contrast/6")}>
          <span className="w-5 shrink-0 text-xs text-muted tabular-nums">{rank(player)}º</span>
          <ProfileLink profile={identity(player)} className="flex min-w-0 flex-1 items-center gap-4">
            <ProfileAvatar profile={identity(player)} className="size-9" />
            <span data-profile-name className="min-w-0 break-words font-medium">{player.name}</span>
          </ProfileLink>
          <span className="grid shrink-0 justify-items-end gap-0.5">
            {showScores && (ScoreIcon ? <span role="img" aria-label={`${player.score} ${result.scoreLabel}`} title={`${player.score} ${result.scoreLabel}`}
              className="flex items-center gap-1 font-semibold tabular-nums"><ScoreIcon className="size-4" aria-hidden="true" />{player.score}</span>
              : <span className="font-semibold tabular-nums">{player.score} <span className="text-xs font-normal text-muted">{result.scoreLabel}</span></span>)}
            {showScores && player.roundScore !== undefined && <span role="img"
              aria-label={`${player.roundScore} na última rodada`} title={`${player.roundScore} na última rodada`}
              className="flex items-center gap-1 text-xs text-muted tabular-nums"><History className="size-3.5" aria-hidden="true" />{player.roundScore}</span>}
            {payout && <span className="flex items-center gap-1 text-xs text-muted tabular-nums"><CroinIcon className="size-3.5 text-[0.625rem]" />{payout.amount.toLocaleString("pt-BR")}{payout.house && " · Casa"}</span>}
          </span>
        </li>;
      })}
    </ol>}
  </>;
}

export function GameResultActions({ leaving, onPlayAgain, onReplay, replayLoading = false }: { leaving: boolean; onPlayAgain?: () => void; onReplay?: () => void; replayLoading?: boolean }) {
  return <div className={cn("grid gap-2", !onPlayAgain ? "flex justify-end" : onReplay ? "grid-cols-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" : "grid-cols-[minmax(0,1fr)_auto]")}>
    {onPlayAgain && <Button disabled={leaving} onClick={onPlayAgain} className={cn("bg-tertiary text-white", onReplay && "col-span-2 sm:col-span-1")}>Jogar novamente</Button>}
    {onReplay && <Button variant="secondary" loading={replayLoading} onClick={onReplay}><RotateCcw className="size-4" aria-hidden="true" />Replay</Button>}
    <DialogClose asChild><Button variant="outline">Fechar</Button></DialogClose>
  </div>;
}
