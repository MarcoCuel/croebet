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
import { bebasNeue } from "./typography";
import { useLeaving } from "./use-leaving";

const faceColors = {
  hidden: "bg-[#FFF4D1]",
  secondary: "bg-secondary",
  brand: "bg-brand",
  neutral: "bg-[#FFF4D1]",
  assassin: "bg-neutral-800",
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
    <GameCard disabled={!enabled} label={label} selected={enabled || selected ? selected : undefined}
    data-word-card data-revealed={card.revealed} data-identity={card.identity ?? "hidden"}
    onChoose={onChoose} style={{ "--cell-index": index, "--word-length": card.word.length } as CSSProperties}
    className={cn(
      "group/word-card relative h-full! min-h-15! w-full min-w-0 overflow-visible rounded-panel border-0 focus-visible:z-10 enabled:hover:ring-0! disabled:opacity-100",
      "motion-safe:animate-codenames-deal motion-safe:[animation-delay:calc(var(--cell-index)*13ms)]",
    )}>
    <Card asChild className={cn(
      "absolute inset-0 flex items-end rounded-[inherit] p-2 inset-ring-6 sm:inset-ring-8",
      "motion-safe:[transition:background-color_210ms,color_210ms,box-shadow_170ms]",
      selected ? "inset-ring-tertiary" : "inset-ring-transparent group-[&:enabled:hover]/word-card:inset-ring-white/85 group-focus-visible/word-card:inset-ring-white/85",
      faceColors[card.identity ?? "hidden"], revealMotion,
    )}>
      <span>
        <span aria-hidden="true" className="pointer-events-none absolute inset-1.5 rounded-[calc(var(--radius-panel)-0.375rem)] bg-black/12 sm:inset-2 sm:rounded-[calc(var(--radius-panel)-0.5rem)]" />
        <span className="pointer-events-none absolute inset-0 [container-type:size]">
          <span data-word-label data-long-word={card.word.length > 12 || undefined} className={cn(
            bebasNeue.className,
            "absolute inset-x-2 bottom-2 block min-w-0 rounded-sm bg-white px-0.5 py-1.5 sm:inset-x-3 sm:bottom-3 sm:py-2",
            "text-center text-[length:clamp(0.625rem,min(calc(160cqi/var(--word-length)),22cqi,29cqb),2.125rem)] leading-none font-normal wrap-anywhere whitespace-normal text-black uppercase",
          )}>{card.word}</span>
        </span>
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
