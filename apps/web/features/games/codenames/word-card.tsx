import type { CSSProperties } from "react";
import { Fingerprint, X } from "lucide-react";
import type { CodenamesView, MatchParticipant } from "@croebet/shared";
import { Card } from "@/components/ui/card";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { GameCard } from "../table-2d/components";
import boardStyles from "./board.module.css";
import { identityLabels } from "./labels";
import { useLeaving } from "./use-leaving";
import styles from "./word-card.module.css";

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
  return <span className="pointer-events-none relative row-start-3 flex w-full items-center justify-center -space-x-1.5 self-center sm:-space-x-1"
    aria-label={seats.map(seat => players[seat]?.name).join(", ") || undefined}>
    {signals.map(({ key: seat, leaving }) =>
      <span className={cn("flex", leaving ? boardStyles.depart : boardStyles.change)} key={seat} aria-hidden="true">
        <ProfileAvatar profile={playerProfile(members, seat, players[seat]?.name ?? "Participante")} className="size-[clamp(0.82rem,3.4cqi,1.75rem)] ring-1 ring-background" />
      </span>)}
    {seats.length > 4 && <span className="rounded-full bg-surface px-1 text-[0.625rem]">+{seats.length - 4}</span>}
  </span>;
}

export function WordCard({ card, index, players, members, showSignals, enabled, selected, onChoose }: {
  card: CodenamesView["cards"][number];
  index: number;
  players: CodenamesView["players"];
  members: MatchParticipant[];
  showSignals: boolean;
  enabled: boolean;
  selected: boolean;
  onChoose: () => void;
}) {
  const label = card.identity ? `${card.word} · ${identityLabels[card.identity]}` : card.word;
  return <GameCard disabled={!enabled} label={label} selected={enabled ? selected : undefined}
    data-word-card data-revealed={card.revealed} data-identity={card.identity ?? "hidden"}
    onChoose={onChoose} style={{ "--cell-index": index } as CSSProperties}
    className={cn("relative min-w-0 overflow-visible rounded-panel border-0 focus-visible:z-10 disabled:opacity-100", styles.card)}>
    <Card asChild className={cn(styles.face, "absolute inset-0 grid grid-rows-[1fr_auto_1fr] place-items-center rounded-[inherit] px-1 py-0.5 sm:px-3",
      faceColors[card.identity ?? "hidden"], selected && "ring-2 ring-inset ring-secondary")}>
      <span>
        <span data-word-label data-long-word={card.word.length > 12 || undefined} className={styles.word}>{card.word}</span>
        {card.identity === "assassin" && <X aria-hidden="true" className="absolute top-1.5 right-1.5 size-3 text-white drop-shadow-sm" />}
        {card.revealed && card.identity !== "assassin" && <Fingerprint aria-hidden="true" className="absolute top-1.5 right-1.5 hidden size-3 text-white/85 drop-shadow-sm sm:block" />}
        {showSignals && <CardSignals seats={card.signals} players={players} members={members} />}
      </span>
    </Card>
  </GameCard>;
}
