import { UserRound } from "lucide-react";
import { ProfileAvatar, ProfileHover, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type TableSeatSummary = {
  status?: string;
  targetNumber?: number;
  score?: number;
  liveScore?: number;
  tokens?: number;
  tokenGoal?: number;
};

export function TableSeatBadge({ name, username, avatarUrl, equippedHatUrl, active, local, compact, onActivate, summary, label, disabled, selected }: {
  name: string; username?: string; avatarUrl?: string | null; equippedHatUrl?: string | null; active: boolean; local: boolean; compact: boolean; onActivate: () => void; summary?: TableSeatSummary; label?: string; disabled?: boolean; selected?: boolean;
}) {
  const profile = { username, name, avatarUrl, equippedHatUrl };
  const canTarget = summary?.targetNumber !== undefined && !disabled;
  const className = cn("flex h-auto w-max min-h-0 items-center justify-start gap-4 rounded-none border-0 bg-transparent p-0 text-left font-normal text-foreground hover:bg-transparent disabled:opacity-100", compact ? "text-xs" : "text-sm", canTarget && "group/seat-target");
  const content = <>
    <ProfileAvatar profile={profile} size={compact ? "md" : "lg"} className={cn( canTarget && "group-hover/seat-target:shadow-[0_0_0_2px_var(--color-secondary)] group-focus-visible/seat-target:shadow-[0_0_0_2px_var(--color-secondary)]",
      selected && (canTarget ? "shadow-[0_0_0_2px_var(--color-secondary)]" : "inset-shadow-[0_0_2.5rem] shadow-[0_0_0_0px] inset-shadow-brand/30 shadow-brand"))} />
    <span className="min-w-0">
      <span className="flex items-baseline gap-2 whitespace-nowrap">{summary?.targetNumber !== undefined && <span className="text-muted tabular-nums">#{summary.targetNumber}</span>}<span className={`max-w-32 truncate font-medium ${active && !summary?.status ? "text-brand" : ""}`}>{name}</span>{summary?.status && <span className={active ? "text-brand" : "text-muted"}>{summary.status}</span>}</span>
      {summary?.score !== undefined && <span className="mt-0.5 flex gap-2 whitespace-nowrap tabular-nums"><span>{summary.score}<span className="sr-only"> pontos</span></span>{summary.liveScore !== undefined && <span className="text-muted">{summary.liveScore} ao vivo</span>}</span>}
      {summary?.tokens !== undefined && <span className="mt-1 flex w-max flex-nowrap items-center gap-1 whitespace-nowrap" aria-label={summary.tokenGoal !== undefined ? `${summary.tokens} de ${summary.tokenGoal} fichas para vencer` : `${summary.tokens} ${summary.tokens === 1 ? "ficha" : "fichas"}`}>
        {Array.from({ length: summary.tokenGoal ?? summary.tokens }, (_, index) => <span key={index} className={`size-3 shrink-0 rounded-full ${index < (summary.tokens ?? 0) ? "bg-brand" : "bg-contrast/10"}`} aria-hidden="true" />)}
        {summary.tokenGoal !== undefined && <span className="ml-1 shrink-0 text-muted tabular-nums" aria-hidden="true">{summary.tokens}/{summary.tokenGoal}</span>}
      </span>}
      {active && <span className="sr-only">{local ? "Sua vez" : "Vez deste jogador"}</span>}
    </span>
  </>;
  if (disabled && username) return <ProfileLink profile={profile} className={className}>{content}</ProfileLink>;
  const action = <Button variant="ghost" onClick={onActivate} disabled={disabled} aria-pressed={selected} aria-label={label ?? `Passar vez para ${name}`} className={className}>{content}</Button>;
  if (!username) return action;
  return <div className="flex items-center gap-1">
    <ProfileHover profile={profile}>{action}</ProfileHover>
    <ProfileLink profile={profile} aria-label={`Ver perfil de ${name}`} className="grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-contrast/10">
      <UserRound className="size-3.5" aria-hidden="true" />
    </ProfileLink>
  </div>;
}
