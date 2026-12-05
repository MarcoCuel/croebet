import type { CSSProperties } from "react";
import { Hand } from "lucide-react";
import type { CodenamesView, MatchParticipant } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { GameCard } from "../table-2d/components";
import { identityBackgrounds } from "./colors";
import { identityLabels } from "./labels";
import { bebasNeue } from "./typography";
import { useLeaving } from "./use-leaving";

const revealedCardArt = {
  secondary: "bg-[url('/games/codenames/azul.png')]",
  brand: "bg-[url('/games/codenames/vermelho.png')]",
  neutral: "bg-[url('/games/codenames/civil.png')]",
  assassin: "bg-[url('/games/codenames/preto.png')]",
};

function CardSignals({ seats, players, members }: {
  seats: number[];
  players: CodenamesView["players"];
  members: MatchParticipant[];
}) {
  const signals = useLeaving(seats.slice(0, 4));
  return <span className="pointer-events-none absolute top-2 left-2 flex items-center -space-x-1.5 sm:top-3 sm:left-3 sm:-space-x-1"
    aria-label={seats.map(seat => players[seat]?.name).join(", ") || undefined}>
    {signals.map(({ key: seat, leaving }) =>
      <span className={cn("flex", leaving ? "motion-safe:animate-codenames-depart motion-reduce:hidden" : "motion-safe:animate-codenames-arrive")} key={seat} aria-hidden="true">
        <ProfileAvatar profile={playerProfile(members, seat, players[seat]?.name ?? "Participante")} className="size-[clamp(0.875rem,2.8cqi,1.375rem)]" />
      </span>)}
    {seats.length > 4 && <span className="rounded-full bg-surface px-1 text-[0.625rem]">+{seats.length - 4}</span>}
  </span>;
}

export function WordCard({ card, index, players, members, enabled, selected, clueSelected, onChoose, onConfirm }: {
  card: CodenamesView["cards"][number];
  index: number;
  players: CodenamesView["players"];
  members: MatchParticipant[];
  enabled: boolean;
  selected: boolean;
  clueSelected: boolean;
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
      "group/word-card relative h-full! min-h-0 w-full min-w-0 overflow-visible rounded-panel border-0 focus-visible:z-10 enabled:hover:ring-0! disabled:opacity-100",
      "motion-safe:animate-codenames-deal motion-safe:[animation-delay:calc(var(--cell-index)*13ms)]",
    )}>
    <Card asChild className={cn(
      "absolute inset-0 flex items-end rounded-[inherit] p-2",
      "motion-safe:[transition:background-color_210ms,color_210ms,box-shadow_170ms]",
      card.revealed ? "inset-ring-2 inset-ring-contrast/20" : [
        "inset-ring-6 sm:inset-ring-8",
        clueSelected ? "inset-ring-tertiary" : "inset-ring-transparent",
        enabled && onConfirm && "group-hover/word-card:inset-ring-tertiary",
      ],
      identityBackgrounds[card.identity ?? "neutral"], revealMotion,
      card.revealed && card.identity && [revealedCardArt[card.identity], "bg-cover bg-center"],
    )}>
      <span>
        {!card.revealed && <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-1.5 rounded-[calc(var(--radius-panel)-0.375rem)] bg-black/12 sm:inset-2 sm:rounded-[calc(var(--radius-panel)-0.5rem)]" />
          <span data-word-label data-long-word={card.word.length > 12 || undefined} className={cn(
            bebasNeue.className,
            "absolute inset-x-2 bottom-2 block min-w-0 rounded-sm bg-codenames-word-strip px-0.5 py-1.5 sm:inset-x-3 sm:bottom-3 sm:py-2",
            "[@media(max-height:40rem)]:bottom-1 [@media(max-height:40rem)]:py-1",
            "text-center text-[length:clamp(0.5625rem,calc(28cqi/var(--word-length)),2rem)] leading-[0.7] font-normal whitespace-nowrap text-white uppercase [[data-theme=light]_&]:text-black",
          )}>{card.word}</span>
          <CardSignals seats={card.signals} players={players} members={members} />
        </>}
      </span>
    </Card>
  </GameCard>
    {onConfirm && <Button type="button" size="icon-sm" aria-label={`Confirmar ${card.word}`} title={`Confirmar ${card.word}`}
      disabled={!enabled} onClick={onConfirm}
      className="bg-tertiary absolute top-1 right-1 z-10 size-[clamp(1.5rem,4cqi,2.25rem)] rounded-full sm:top-2 sm:right-2">
      <Hand aria-hidden="true" className="size-4" />
    </Button>}
  </div>;
}
