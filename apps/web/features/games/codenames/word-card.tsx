import type { CSSProperties } from "react";
import { Check, Fingerprint, X } from "lucide-react";
import type { CodenamesView, MatchParticipant } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { GameCard } from "../table-2d/components";
import { identityLabels } from "./labels";
import { useLeaving } from "./use-leaving";

const faceColors = {
  hidden: "bg-flip-card text-foreground",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  brand: "bg-brand text-secondary-foreground",
  neutral: "bg-contrast/12 text-foreground border-contrast/8",
  assassin: "bg-neutral-950 text-white",
};

function CardSignals({ seats, players, members }: {
  seats: number[];
  players: CodenamesView["players"];
  members: MatchParticipant[];
}) {
  const signals = useLeaving(seats.slice(0, 4));
  return <span className="pointer-events-none absolute top-1.5 left-1.5 right-[clamp(2rem,5cqi,3rem)] flex items-center justify-start -space-x-1.5 self-center sm:-space-x-1"
    aria-label={seats.map(seat => players[seat]?.name).join(", ") || undefined}>
    {signals.map(({ key: seat, leaving }) =>
      <span className={cn("flex", leaving ? "motion-safe:animate-codenames-depart motion-reduce:hidden" : "motion-safe:animate-codenames-arrive")} key={seat} aria-hidden="true">
        <ProfileAvatar profile={playerProfile(members, seat, players[seat]?.name ?? "Participante")} className="size-[clamp(0.82rem,2.8cqi,1.25rem)] ring-1 ring-background" />
      </span>)}
    {seats.length > 4 && <span className="rounded-full bg-surface px-1 text-[0.625rem]">+{seats.length - 4}</span>}
  </span>;
}

export function WordCard({ card, index, players, members, showSignals, enabled, selected, onChoose, onConfirm }: {
  card: CodenamesView["cards"][number];
  index: number;
  players: CodenamesView["players"];
  members: MatchParticipant[];
  showSignals: boolean;
  enabled: boolean;
  selected: boolean;
  onChoose: () => void;
  onConfirm?: () => void;
}) {
  const label = card.identity ? `${card.word} · ${identityLabels[card.identity]}` : card.word;
  const revealMotion = card.revealed
    ? card.identity === "assassin" ? "motion-safe:animate-codenames-assassin" : "motion-safe:animate-codenames-reveal"
    : card.identity && "motion-safe:animate-codenames-finish motion-safe:[animation-delay:calc(var(--cell-index)*17ms)]";
  return <div className="relative min-w-0" data-word-cell>
    <GameCard disabled={!enabled} label={label} selected={enabled ? selected : undefined}
    data-word-card data-revealed={card.revealed} data-identity={card.identity ?? "hidden"}
    onChoose={onChoose} style={{ "--cell-index": index, "--word-length": card.word.length } as CSSProperties}
    className={cn(
      "group/word-card relative w-full min-w-0 overflow-visible rounded-panel border-0 focus-visible:z-10 disabled:opacity-100",
      "min-h-[clamp(3.75rem,16cqi,5.5rem)]! @min-[34rem]/codenames:min-h-[clamp(4.25rem,calc((100dvh-var(--header-height,4rem)-16rem)/5),11rem)]!",
      "motion-safe:animate-codenames-deal motion-safe:[animation-delay:calc(var(--cell-index)*13ms)]",
    )}>
    <Card asChild className={cn(
      "absolute inset-0 flex items-end rounded-[inherit] p-1.5 sm:p-3",
      "bg-[linear-gradient(145deg,rgb(255_255_255_/_10%),transparent_56%,rgb(0_0_0_/_18%))]",
      "group-[&:enabled:hover]/word-card:-translate-y-0.5 motion-safe:[transition:background-color_210ms,color_210ms,border-color_210ms,translate_170ms]",
      faceColors[card.identity ?? "hidden"], selected && "ring-2 ring-inset ring-secondary", revealMotion,
    )}>
      <span>
        <span data-word-label data-long-word={card.word.length > 12 || undefined} className={cn(
          "absolute inset-x-1.5 bottom-1.5 block min-w-0 rounded-[0.35rem] sm:inset-x-3 sm:bottom-2 bg-codenames-word-strip px-[0.16em] py-[0.15em]",
          "text-center text-[length:clamp(0.45rem,calc(21cqi/var(--word-length)),1.5rem)] leading-[1.05] font-extrabold whitespace-nowrap text-white uppercase",
        )}>{card.word}</span>
        {card.identity === "assassin" && <X aria-hidden="true" className="absolute top-1.5 right-1.5 size-3 text-white drop-shadow-sm" />}
        {card.revealed && card.identity !== "assassin" && <Fingerprint aria-hidden="true" className="absolute top-1.5 right-1.5 hidden size-3 text-white/85 drop-shadow-sm sm:block" />}
        {showSignals && <CardSignals seats={card.signals} players={players} members={members} />}
      </span>
    </Card>
  </GameCard>
    {onConfirm && <Button type="button" size="icon-sm" aria-label={`Confirmar ${card.word}`} title={`Confirmar ${card.word}`}
      disabled={!enabled} onClick={onConfirm}
      className="absolute top-1 right-1 z-10 size-[clamp(1.5rem,4cqi,2.25rem)] rounded-full sm:top-2 sm:right-2">
      <Check aria-hidden="true" className="size-4" />
    </Button>}
  </div>;
}
