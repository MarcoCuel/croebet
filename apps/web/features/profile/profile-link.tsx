"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { usernameSchema, type ProfilePreview } from "@croebet/shared";
import { AvatarFallback, AvatarImage, type AvatarSize } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { cachedProfilePreview, loadProfilePreview } from "./profile-preview-cache";
import { UserAvatar } from "./user-avatar";

export type ProfileIdentity = { username?: string | null; name: string; avatarUrl?: string | null; equippedHatUrl?: string | null };
const formatCount = new Intl.NumberFormat("pt-BR");
const profileHref = (username: string) => `/perfil/${encodeURIComponent(username)}`;

export function ProfileAvatar({ profile, size, className }: { profile: ProfileIdentity; size?: AvatarSize; className?: string }) {
  return <UserAvatar username={profile.username} equippedHatUrl={profile.equippedHatUrl} size={size} className={className} aria-hidden="true">
    <AvatarImage src={profile.avatarUrl ?? undefined} />
    <AvatarFallback>{Array.from(profile.name)[0]?.toLocaleUpperCase("pt-BR")}</AvatarFallback>
  </UserAvatar>;
}

type ProfileLinkProps = Omit<ComponentProps<typeof Link>, "href" | "prefetch" | "onNavigate"> & {
  profile: ProfileIdentity; href?: string; onNavigate?: () => void; children: ReactNode;
};

export function ProfileLink({ profile, href, onNavigate, children, className, onClick, ...props }: ProfileLinkProps) {
  const destination = href ?? (profile.username && usernameSchema.safeParse(profile.username).success ? profileHref(profile.username) : undefined);
  if (!destination) return <span className={className}>{children}</span>;
  return <ProfileHover profile={profile} onNavigate={onNavigate}>
    <Link href={destination} prefetch={false} className={className} onNavigate={onNavigate}
      onClick={event => { event.stopPropagation(); onClick?.(event); }} {...props}>{children}</Link>
  </ProfileHover>;
}

export function ProfileHover({ profile, children, onNavigate }: {
  profile: ProfileIdentity; children: ReactElement; onNavigate?: () => void;
}) {
  const trigger = useRef<HTMLElement>(null);
  const pointerOpen = useRef<ReturnType<typeof setTimeout> | null>(null);
  const eligible = useRef(false);
  function cancelPointerOpen() {
    if (pointerOpen.current) clearTimeout(pointerOpen.current);
    pointerOpen.current = null;
  }
  useEffect(() => cancelPointerOpen, []);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [placement, setPlacement] = useState<{ container: HTMLElement | null } | null>(null);
  if (!profile.username || !usernameSchema.safeParse(profile.username).success) return children;

  const username = profile.username;
  function changeOpen(open: boolean) {
    if (open && !eligible.current) return;
    const parent = trigger.current?.closest<HTMLElement>("[data-slot=dialog-content]");
    const fullscreen = document.fullscreenElement;
    setPlacement(open ? { container: parent ?? (fullscreen instanceof HTMLElement ? fullscreen : null) } : null);
  }
  return <HoverCard open={!!placement} onOpenChange={changeOpen} openDelay={350} closeDelay={250}>
    <HoverCardTrigger
      anchor={anchor}
      onPointerOver={event => {
        if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
        trigger.current = event.currentTarget;
        const part = event.target.closest<HTMLElement>('[data-slot="avatar"], [data-profile-name]');
        const hasParts = !!event.currentTarget.querySelector('[data-slot="avatar"], [data-profile-name]');
        eligible.current = !!part || !hasParts;
        cancelPointerOpen();
        if (!eligible.current) {
          setPlacement(null);
          return;
        }
        setAnchor(part ?? null);
        pointerOpen.current = setTimeout(() => changeOpen(true), 350);
      }}
      onPointerLeave={cancelPointerOpen}
      onFocus={event => {
        eligible.current = true;
        trigger.current = event.currentTarget;
        setAnchor(null);
      }}
      onPointerDown={() => { cancelPointerOpen(); setPlacement(null); }}
    >{children}</HoverCardTrigger>
    {placement && <HoverCardContent align="center" container={placement.container} onClick={event => event.stopPropagation()}>
      <ProfilePreviewContent key={username} profile={profile} username={username} onNavigate={() => { setPlacement(null); onNavigate?.(); }} />
    </HoverCardContent>}
  </HoverCard>;
}

function ProfilePreviewContent({ profile, username, onNavigate }: { profile: ProfileIdentity; username: string; onNavigate: () => void }) {
  const [preview, setPreview] = useState<ProfilePreview | null | undefined>(() => cachedProfilePreview(username));
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void loadProfilePreview(username).then(data => { if (active) setPreview(data); }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [username]);

  const identity = preview ? { username: preview.username, name: preview.displayName, avatarUrl: preview.avatarUrl, equippedHatUrl: preview.equippedHatUrl } : profile;
  return <div className="grid gap-2">
    <div className="flex min-w-0 items-center gap-4">
      <ProfileAvatar profile={identity} />
      <div className="min-w-0">
        <p className="truncate font-semibold">{identity.name}</p>
        <p className="truncate text-xs text-muted">@{identity.username}</p>
      </div>
    </div>
    {preview ? <dl className="flex justify-around gap-2 rounded-xl border border-contrast/6 p-2 text-center">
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
