import {getGameDefinition,gameSettingBadges,legacyGameIdentity, type MatchHistoryItem} from "@croebet/shared";
import { Trophy } from "lucide-react";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const matchStatusLabels = { playing: "Em andamento", finished: "Concluída", abandoned: "Encerrada sem vencedor" };
export type HistoryPlayer = MatchHistoryItem["players"][number];

export function MatchPlayerAvatar({ player, className }: { player: Pick<HistoryPlayer, "name" | "username" | "avatarUrl">; className?: string }) {
  return <ProfileAvatar profile={player} className={cn("size-8", className)} />;
}

export function MatchBadges({ match }: { match: Pick<MatchHistoryItem, "status" | "options" | "game" | "validForStats"> }) {
  return <div className="flex flex-wrap items-center gap-2">
    <Badge variant="secondary" className={match.status === "playing" ? "bg-prediction-yes/10 text-prediction-yes" : undefined}>{matchStatusLabels[match.status]}</Badge>
    {match.validForStats === false && <Badge variant="secondary" className="bg-prediction-no/10 text-prediction-no">Inválida</Badge>}
    {gameSettingBadges(getGameDefinition(match.game ?? legacyGameIdentity.id, match.options)!,match.options).map(badge=><Badge key={badge.label} variant={badge.variant}>{badge.label}</Badge>)}
  </div>;
}

export function MatchPlayerIdentity({ player }: { player: HistoryPlayer }) {
  return <span className="inline-flex min-w-0 items-center gap-2">
    <ProfileLink profile={player} className="flex min-w-0 items-center gap-2">
      <MatchPlayerAvatar player={player} />
      <span data-profile-name className="truncate text-sm">{player.name}</span>
    </ProfileLink>
    {player.winner && <Trophy className="size-3.5 shrink-0 text-brand" aria-label="Vencedor" />}
    {player.bot && <Badge variant="secondary">Bot</Badge>}
  </span>;
}
