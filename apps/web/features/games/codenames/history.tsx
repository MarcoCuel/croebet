import type { CodenamesEvent, CodenamesView, MatchParticipant } from "@croebet/shared";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import type { GameHistoryEntry } from "../game-history";
import { playerProfile } from "../player-name";
import { identityBackgrounds } from "./colors";
import { identityLabels, teamLabels } from "./labels";
import { bebasNeue } from "./typography";

export function codenamesHistory(view: CodenamesView, members: MatchParticipant[]): GameHistoryEntry[] {
  const entries: GameHistoryEntry[] = [];
  let team = view.team;
  let reveals: Extract<CodenamesEvent, { kind: "reveal" }>[] = [];
  const profile = (seat: number) => playerProfile(members, seat, view.players[seat]?.name ?? "Participante");

  // The event log is newest first. A turn event records the team that just took over.
  for (const event of view.history) {
    if (event.kind === "turn") {
      team = event.team === "secondary" ? "brand" : "secondary";
      reveals = [];
    } else if (event.kind === "reveal") {
      reveals.push(event);
    } else if (event.kind === "clue") {
      const author = profile(event.seat);
      entries.push({
        message: <div className="grid gap-2">
          <div className={cn(bebasNeue.className, identityBackgrounds[team],
            "flex items-center gap-1.5 rounded-md p-1 text-base leading-none font-normal text-black sm:text-lg")}>
            <span className="sr-only">{teamLabels[team]}</span>
            <ProfileLink profile={author} aria-label={author.name} className="shrink-0">
              <ProfileAvatar profile={author} className="size-7" />
            </ProfileLink>
            <span className="min-w-0 flex-1 rounded-sm bg-white px-1 py-0.5 text-center wrap-anywhere uppercase">{event.clue.word}</span>
            <span className="rounded-full bg-white px-1.5 py-0.5 tabular-nums" aria-label="Associações">{event.clue.quantity === "unlimited" ? "∞" : event.clue.quantity}</span>
          </div>
          {reveals.length > 0 && <div role="group" aria-label="Cartas viradas" className="flex flex-wrap gap-1">
            {reveals.reverse().map(({ word, identity, seat }) => {
              const player = profile(seat);
              return <span key={word} data-revealed-word={identity} className={cn(bebasNeue.className, identityBackgrounds[identity],
                "inline-flex max-w-full items-center gap-1 rounded-sm px-1 py-0.5 text-sm leading-none wrap-anywhere uppercase",
                identity === "assassin" ? "text-white" : "text-black")}>
                <ProfileLink profile={player} aria-label={player.name} className="shrink-0">
                  <ProfileAvatar profile={player} className="size-5" />
                </ProfileLink>
                <span className="min-w-0">{word}</span>
                <span className="sr-only">, {identityLabels[identity]}</span>
              </span>;
            })}
          </div>}
        </div>,
      });
      reveals = [];
    }
  }
  return entries;
}
