import type { ReactNode } from "react";
import { ProfileAvatar, ProfileLink, type ProfileIdentity } from "@/features/profile/profile-link";

export type GameHistoryEntry = {
  message: ReactNode;
  player?: ProfileIdentity;
  card?: ReactNode;
};

/** Entries arrive newest first; game adapters supply only public event data. */
export function GameHistory({ entries }: { entries: GameHistoryEntry[] }) {
  return <ol className="space-y-3">{entries.length ? entries.map((entry, index) => (
    <li key={index} className="flex items-center gap-2 border-b border-contrast/6 pb-3 last:border-0">
      {entry.player && <ProfileLink profile={entry.player} aria-label={entry.player.name} className="shrink-0"><ProfileAvatar profile={entry.player} className="size-7" /></ProfileLink>}
      <div className="min-w-0 flex-1 break-words">{entry.player && typeof entry.message === "string" && entry.message.startsWith(entry.player.name + " ") ? <>
        <ProfileLink profile={entry.player}>{entry.player.name}</ProfileLink>{entry.message.slice(entry.player.name.length)}
      </> : entry.message}</div>
      {entry.card && <div className="h-14 w-9 shrink-0 [&>*]:h-full [&>*]:w-full [&>*]:rounded-md">{entry.card}</div>}
    </li>
  )) : <li>Aguardando a primeira jogada.</li>}</ol>;
}
