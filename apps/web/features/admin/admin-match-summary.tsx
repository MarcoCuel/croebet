import {getGameDefinition,gameSettingBadges,legacyGameIdentity, type MatchHistoryItem} from "@croebet/shared";
import { Trophy } from "lucide-react";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { Badge } from "@/components/ui/badge";
import type { ComponentProps } from "react";

export const matchStatusLabels = { playing: "Em andamento", finished: "Concluída", abandoned: "Encerrada sem vencedor" };
export type HistoryPlayer = MatchHistoryItem["players"][number];

export function MatchPlayerAvatar({ player, size = "sm" }: { player: Pick<HistoryPlayer, "name" | "username" | "avatarUrl" | "equippedHatUrl">; size?: ComponentProps<typeof ProfileAvatar>["size"] }) {
  return <ProfileAvatar profile={player} size={size} />;
}

export function MatchBadges({ match }: { match: Pick<MatchHistoryItem, "status" | "options" | "game" | "validForStats" | "casual"> }) {
  return <div className="flex flex-wrap items-center gap-2">
    <Badge variant="secondary" className={match.status === "playing" ? "bg-prediction-yes/10 text-prediction-yes" : undefined}>{matchStatusLabels[match.status]}</Badge>
    {match.casual && <Badge variant="secondary">Casual</Badge>}
    {match.validForStats === false && <Badge variant="secondary" className="bg-prediction-no/10 text-prediction-no">Inválida</Badge>}
    {gameSettingBadges(getGameDefinition(match.game ?? legacyGameIdentity.id)!,match.options).map(badge=><Badge key={badge.label} variant={badge.variant}>{badge.label}</Badge>)}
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
