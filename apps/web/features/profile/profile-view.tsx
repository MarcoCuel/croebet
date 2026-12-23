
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

const format = new Intl.NumberFormat("pt-BR");

export function ProfileView({ profile }: { profile: PublicProfile }) {
  const { username: currentUsername } = useSession();

  const own =
    currentUsername?.toLowerCase() ===
    profile.username.toLowerCase();

  const identity = {
    username: profile.username,
    name: profile.displayName,
    avatarUrl: profile.avatarUrl,
    equippedHatUrl: profile.equippedHatUrl,
  };

  const stats = profile.activity.days.reduce(
    (total, day) => ({
      games: total.games + day.games,
      wins: total.wins + day.wins,
    }),
    { games: 0, wins: 0 },
  );

  const winRate = stats.games
    ? Math.round((stats.wins / stats.games) * 100)
    : null;

  return (
    <section className="mx-auto grid w-full max-w-5xl min-w-0 gap-8 py-6 sm:py-8">
      <header className="flex min-w-0 items-start gap-5">
        <div className="group/avatar relative shrink-0">
          <UserAvatar
            username={profile.username}
            equippedHatUrl={profile.equippedHatUrl}
            size="xl"
            aria-hidden="true"
          >
            <AccountAvatarImage
              name={profile.username}
              src={profile.avatarUrl}
            />
            <AvatarFallback>
              {Array.from(profile.displayName)[0]?.toLocaleUpperCase("pt-BR")}
            </AvatarFallback>
          </UserAvatar>

          {own && <AvatarSettings variant="profile" />}
        </div>

        <div className="grid min-w-0 flex-1 gap-1">
          <h1 className="text-2xl font-semibold wrap-anywhere">
            <ProfileLink profile={identity}>
              {profile.displayName}
            </ProfileLink>
          </h1>

          <p className="text-sm text-muted wrap-anywhere">
            <ProfileLink profile={identity}>
              @{profile.username}
            </ProfileLink>
          </p>

          <ProfileEmblems
            key={profile.username}
            profile={profile}
            own={own}
          />
        </div>
      </header>

      <section
        aria-labelledby="profile-stats-title"
        className="grid gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="profile-stats-title" className="font-semibold">
            Estatísticas
          </h2>

          <span className="text-xs text-muted">
            Período de atividade
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <ProfileStat
            label="Partidas"
            value={format.format(stats.games)}
          />

          <ProfileStat
            label="Vitórias"
            value={format.format(stats.wins)}
          />

          <ProfileStat
            label="Taxa de vitória"
            value={winRate === null ? "—" : `${winRate}%`}
          />
        </div>
      </section>

      <ActivityHeatmap
        key={profile.username}
        activity={profile.activity}
      />

      <section
        aria-labelledby="profile-history-title"
        className="grid min-w-0 gap-3"
      >
        <h2
          id="profile-history-title"
          className="font-semibold"
        >
          Histórico
        </h2>

        <Card className="w-full min-w-0">
          <ActivityHistoryPanel
            key={profile.username}
            endpoint={`/api/v1/profiles/${encodeURIComponent(profile.username)}/matches`}
            title="Partidas jogadas"
            emptyMessage="Nenhuma partida registrada ainda."
            linkMatches={false}
          />
        </Card>
      </section>
    </section>
  );
}

function ProfileStat({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <Card className="grid min-w-0 gap-1 p-3 sm:p-5">
      <span className="text-xl font-semibold tabular-nums sm:text-2xl">
        {value}
      </span>

      <span className="text-xs text-muted sm:text-sm">
        {label}
      </span>
    </Card>
  );
}
