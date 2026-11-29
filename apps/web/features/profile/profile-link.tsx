"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { usernameSchema, type ProfilePreview } from "@croebet/shared";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { cachedProfilePreview, loadProfilePreview } from "./profile-preview-cache";
import { useOnlineUsers } from "./online-users-provider";

export type ProfileIdentity = { username?: string | null; name: string; avatarUrl?: string | null };
const formatJoinDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" });
const formatCount = new Intl.NumberFormat("pt-BR");
const profileHref = (username: string) => `/perfil/${encodeURIComponent(username)}`;

export function ProfileAvatar({ profile, className }: { profile: ProfileIdentity; className?: string }) {
  return <Avatar className={className} aria-hidden="true">
    <AvatarImage src={profile.avatarUrl ?? undefined} />
    <AvatarFallback>{Array.from(profile.name)[0]?.toLocaleUpperCase("pt-BR")}</AvatarFallback>
  </Avatar>;
}

export function PresenceDot({ online }: { online: boolean }) {
  return <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", online ? "bg-tertiary" : "bg-muted/60")} />;
}

type ProfileLinkProps = Omit<ComponentProps<typeof Link>, "href" | "prefetch" | "onNavigate"> & {
  profile: ProfileIdentity; onNavigate?: () => void; children: ReactNode;
};

export function ProfileLink({ profile, onNavigate, children, className, onClick, ...props }: ProfileLinkProps) {
  if (!profile.username || !usernameSchema.safeParse(profile.username).success) return <span className={className}>{children}</span>;
  return <ProfileHover profile={profile} onNavigate={onNavigate}>
    <Link href={profileHref(profile.username)} prefetch={false} className={cn("hover:text-brand", className)} onNavigate={onNavigate}
      onClick={event => { event.stopPropagation(); onClick?.(event); }} {...props}>{children}</Link>
  </ProfileHover>;
}

export function ProfileHover({ profile, children, onNavigate }: {
  profile: ProfileIdentity; children: ReactElement; onNavigate?: () => void;
}) {
  const trigger = useRef<HTMLAnchorElement>(null);
  const [placement, setPlacement] = useState<{ container: HTMLElement | null } | null>(null);
  if (!profile.username || !usernameSchema.safeParse(profile.username).success) return children;

  const username = profile.username;
  function changeOpen(open: boolean) {
    const parent = trigger.current?.closest<HTMLElement>("[data-slot=dialog-content]");
    const fullscreen = document.fullscreenElement;
    setPlacement(open ? { container: parent ?? (fullscreen instanceof HTMLElement ? fullscreen : null) } : null);
  }
  return <HoverCard open={!!placement} onOpenChange={changeOpen} openDelay={350} closeDelay={250}>
    <HoverCardTrigger ref={trigger} onPointerDown={() => setPlacement(null)}>{children}</HoverCardTrigger>
    {placement && <HoverCardContent container={placement.container} onClick={event => event.stopPropagation()}>
      <ProfilePreviewContent key={username} profile={profile} username={username} onNavigate={() => { setPlacement(null); onNavigate?.(); }} />
    </HoverCardContent>}
  </HoverCard>;
}

function ProfilePreviewContent({ profile, username, onNavigate }: { profile: ProfileIdentity; username: string; onNavigate: () => void }) {
  const [preview, setPreview] = useState<ProfilePreview | null | undefined>(() => cachedProfilePreview(username));
  const [error, setError] = useState(false);
  const { items, usernames, unavailable } = useOnlineUsers();
  useEffect(() => {
    let active = true;
    void loadProfilePreview(username).then(data => { if (active) setPreview(data); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [username]);

  const identity = preview ? { username: preview.username, name: preview.displayName, avatarUrl: preview.avatarUrl } : profile;
  const online = usernames.has((identity.username ?? username).toLowerCase());
  return <div className="grid gap-3">
    <div className="flex min-w-0 items-center gap-3">
      <ProfileAvatar profile={identity} className="size-11" />
      <div className="min-w-0">
        <p className="truncate font-semibold">{identity.name}</p>
        <p className="truncate text-xs text-muted">@{identity.username}</p>
      </div>
    </div>
    <p className="flex items-center gap-2 text-xs text-muted">
      {items && <PresenceDot online={online} />}
      {items ? (online ? "Online" : "Offline") : unavailable ? "Presença indisponível" : "Consultando presença…"}
      {preview && <span>· Desde <time dateTime={preview.joinedAt}>{formatJoinDate.format(new Date(preview.joinedAt))}</time></span>}
    </p>
    {preview ? <dl className="grid grid-cols-3 gap-2 border-t border-contrast/6 pt-3 text-center">
      {([["Partidas válidas", preview.matches], ["Vitórias", preview.wins], ["Conquistas", preview.achievements]] as const).map(([label, value]) =>
        <div className="flex flex-col-reverse gap-0.5" key={label}>
          <dt className="text-xs text-muted">{label}</dt><dd className="font-semibold tabular-nums">{formatCount.format(value)}</dd>
        </div>)}
    </dl> : preview === null || error ? <p className="text-xs text-muted">{error ? "Resumo indisponível." : "Perfil indisponível."}</p> : <Skeleton className="h-10 w-full" />}
    {preview !== null && <Button asChild variant="secondary" size="sm">
      <Link href={profileHref(preview?.username ?? username)} prefetch={false} onNavigate={onNavigate}>Ver perfil</Link>
    </Button>}
  </div>;
}
