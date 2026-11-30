"use client";

import { ActivityHistoryPanel } from "@/components/shared/activity-history";
import type { PublicProfile } from "@croebet/shared";
import { AvatarFallback } from "@/components/ui/avatar";
import { UserAvatar } from "@/features/profile/user-avatar";
import { AccountAvatarImage } from "@/features/auth/account-avatar-image";
import { useSession } from "@/features/auth/session-context";
import { AvatarSettings } from "@/features/settings/avatar-settings";
import { ActivityHeatmap } from "@/features/profile/activity-heatmap";
import { Card } from "@/components/ui/card";
import { ProfileEmblems } from "./profile-emblems";
import { ProfileLink } from "./profile-link";

export function ProfileView({ profile }: { profile: PublicProfile }) {
  const { username: currentUsername } = useSession();
  const own = currentUsername?.toLowerCase() === profile.username.toLowerCase();
  const identity = { username: profile.username, name: profile.displayName, avatarUrl: profile.avatarUrl };

  return (
    <section className="mx-auto flex w-full max-w-5xl min-w-0 flex-col items-center py-12 text-center sm:py-16">
      <div className="group/avatar relative">
        <ProfileLink profile={identity} aria-label={profile.displayName} className="block rounded-full">
          <UserAvatar username={profile.username} className="size-24" aria-hidden="true">
            <AccountAvatarImage name={profile.username} src={profile.avatarUrl} />
            <AvatarFallback className="text-3xl">{Array.from(profile.displayName)[0]?.toLocaleUpperCase("pt-BR")}</AvatarFallback>
          </UserAvatar>
        </ProfileLink>
        {own && (
          <AvatarSettings variant="profile" />
        )}
      </div>
      <h1 className="mt-5 max-w-full text-2xl font-semibold wrap-anywhere"><ProfileLink profile={identity}>{profile.displayName}</ProfileLink></h1>
      <p className="mt-2 max-w-full text-sm text-muted wrap-anywhere"><ProfileLink profile={identity}>@{profile.username}</ProfileLink></p>
      <ProfileEmblems key={profile.username} profile={profile} own={own} />
      <ActivityHeatmap key={profile.username} activity={profile.activity} />
      <Card className="mt-10 w-full max-w-xl text-left">
        <ActivityHistoryPanel
          key={profile.username}
          endpoint={`/api/v1/profiles/${encodeURIComponent(profile.username)}/matches`}
          title="Partidas jogadas"
          emptyMessage="Nenhuma partida registrada ainda."
          linkMatches={false}
        />
      </Card>
    </section>
  );
}
