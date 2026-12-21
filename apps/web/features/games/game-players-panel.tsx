"use client";

import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { Bot } from "lucide-react";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { PlayerTargetButton, type PlayerTargetSelection } from "./player-target-picker";
import { Card } from "@/components/ui/card";

export const MatchSpectatorsContext = createContext<string[] | undefined>(undefined);

export function GamePlayersPanel({ children, header, footer, className, label = "Jogadores da mesa", role, spectators, showSpectators = true }: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  className?: string;
  label?: string;
  role?: "group" | "region";
  spectators?: string[];
  showSpectators?: boolean;
}) {
  const liveSpectators = useContext(MatchSpectatorsContext);
  const names = spectators ?? liveSpectators;
  return <Card aria-label={label} role={role}
    className={cn("min-w-0 shrink-0 overflow-y-auto overscroll-contain p-2", className)} data-lenis-prevent>
    {header}
    <ul className="min-w-0 space-y-1">{children}</ul>
    {footer}
    {showSpectators && !!names?.length && <p className="mt-2 wrap-anywhere px-2 pb-1 text-xs text-muted">
      Voyeurs: {names.join(", ")}
    </p>}
  </Card>;
}

export function GamePlayerRow({ profile, seat, current, inactive, compact, bot, avatarBadge, detail, summary, footer, targeting, fullName }: {
  profile: ComponentProps<typeof ProfileAvatar>["profile"];
  seat: number;
  current?: boolean;
  inactive?: boolean;
  compact?: boolean;
  fullName?: boolean;
  bot?: boolean;
  avatarBadge?: ReactNode;
  detail?: ReactNode;
  summary?: ReactNode;
  footer?: ReactNode;
  targeting?: PlayerTargetSelection;
}) {
  const target = targeting?.seats.includes(seat) ? targeting : undefined;
  const selected = target?.selected === seat;
  const avatar = <ProfileAvatar profile={profile} className={cn(
    "shrink-0 transition-[box-shadow,opacity] duration-300 motion-reduce:transition-none",
    compact ? "size-7" : "size-9", current && "ring-2 ring-brand", inactive && "opacity-50",
  )} />;
  return <li data-player-seat={seat} data-target-preview={selected || undefined} aria-current={current || undefined}
    className={cn("relative flex min-w-0 items-center gap-2 rounded-panel", compact ? "p-1.5" : "p-2", footer && "flex-wrap gap-y-1")}>
    <div className="relative shrink-0">
      {target ? avatar : <ProfileLink profile={profile} aria-label={profile.name} className="block">{avatar}</ProfileLink>}
      {bot && <span role="img" aria-label="Bot" title="Bot" className="absolute -top-1 -left-1 rounded-full bg-surface">
        <Bot className="size-4" aria-hidden="true" />
      </span>}
      {avatarBadge && <div className="pointer-events-none absolute -bottom-0.5 -left-0.5">{avatarBadge}</div>}
    </div>
    <div className={cn("flex-1", fullName ? "shrink-0" : "min-w-0")}>
      <div className="flex min-w-0 items-center gap-2">
        {target ? <>
          <span className="shrink-0 text-xs text-muted tabular-nums">#{seat + 1}</span>
          <span className={cn("text-sm font-medium", fullName ? "whitespace-nowrap" : "truncate")}>{profile.name}</span>
        </> : <ProfileLink profile={profile} className={cn("text-sm font-medium", fullName ? "whitespace-nowrap" : "truncate", current && "text-brand")}>{profile.name}</ProfileLink>}
      </div>
      {detail && <div className="wrap-anywhere text-xs text-muted">{detail}</div>}
    </div>
    {summary}
    {footer && <div className="basis-full">{footer}</div>}
    {target && <PlayerTargetButton label={`Escolher ${profile.name} na lista de jogadores`} selected={selected}
      onChoose={() => target.choose(seat)} />}
  </li>;
}
