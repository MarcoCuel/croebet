import type { ComponentProps, CSSProperties, KeyboardEvent, ReactNode } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { PlayerTargetButton } from "../player-target-picker";

const faceClass = "absolute inset-0 overflow-hidden rounded-[inherit] [backface-visibility:hidden] inset-ring-1 inset-ring-contrast/12";

export const handCardMotion = "transition-[translate] duration-150 ease-out motion-reduce:transition-none";
export const raisedHandCard = "-translate-y-1/6";
export const hoveredHandCard = "hover:-translate-y-1/6";
// Counter the lift so the original area stays hoverable and clickable.
export const handCardHoverHitbox = "after:absolute after:inset-0 after:transition-[translate] after:duration-150 after:ease-out motion-reduce:after:transition-none hover:after:translate-y-1/6";
export const handCardFocus = "focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground";

export function CardFaces({ front, back, className, ...props }: ComponentProps<"span"> & { front?: ReactNode; back: ReactNode }) {
  return <span {...props} data-table-card-face className="absolute inset-0 rounded-[inherit] [transform-style:preserve-3d]">
    <span className={cn(faceClass, className)}>{front ?? back}</span>
    {front != null && <span className={cn(faceClass, "[transform:rotateY(180deg)]", className)}>{back}</span>}
  </span>;
}

type CardProps = Pick<ComponentProps<"span">, "children" | "className" | "title" | "style" | "aria-hidden" | "aria-keyshortcuts"> & {
  label?: string;
  onChoose?: () => void;
  disabled?: boolean;
  selected?: boolean;
  inHand?: boolean;
  stableHitbox?: boolean;
};

export function GameCard({ label, className, onChoose, disabled, selected, inHand, stableHitbox, children, ...props }: CardProps) {
  const liftFace = inHand && stableHitbox;
  const liftCard = inHand && !liftFace;
  const shape = cn("relative isolate block shrink-0 overflow-hidden rounded-lg select-none [perspective:700px]",
    liftCard && handCardMotion, liftCard && selected && raisedHandCard, className,
    liftCard && !disabled && cn("overflow-visible", hoveredHandCard, handCardHoverHitbox),
    liftFace && "group/hand-card overflow-visible disabled:opacity-100");
  const content = liftFace ? <span data-table-hand-face className={cn(
    "absolute inset-0 rounded-[inherit] group-focus-visible/hand-card:outline-solid group-focus-visible/hand-card:outline-2 group-focus-visible/hand-card:outline-offset-2 group-focus-visible/hand-card:outline-foreground",
    handCardMotion, !disabled && "group-hover/hand-card:-translate-y-1/6", selected && raisedHandCard,
  )}>{children}</span> : children;
  if (onChoose) return <Button {...props} type="button" variant="flat" aria-label={label} aria-pressed={selected} disabled={disabled}
    onClick={onChoose} className={cn(shape, "h-auto min-h-0 p-0 enabled:cursor-pointer",
      inHand ? cn("border-0 hover:bg-transparent", !liftFace && handCardFocus) : "enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:ring-2 focus-visible:ring-secondary")}>{content}</Button>;
  return <span {...props} className={shape} role={label ? "img" : undefined} aria-label={label}>{content}</span>;
}

export function CardHand({ crowded, stacked, count = 0, className, style, onKeyDown, ...props }: ComponentProps<"div"> & { crowded?: boolean; stacked?: boolean; count?: number }) {
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);
    if (!crowded || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const cards = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const index = cards.findIndex(card => card === event.target);
    if (index < 0) return;
    const next = event.key === "Home" ? 0 : event.key === "End" ? cards.length - 1 : index + (event.key === "ArrowLeft" ? -1 : 1);
    if (cards[next]) {
      event.preventDefault();
      cards[next].focus();
    }
  }

  return <div {...props} onKeyDown={crowded ? navigate : onKeyDown}
    style={crowded ? { ...style, "--table-hand-gaps": Math.max(1, count - 1) } as CSSProperties : style}
    className={cn("flex items-end justify-center gap-2",
      stacked && "[&>[data-table-stacked]+[data-table-stacked]]:ml-[calc(-1*var(--table-stack-overlap,1.25rem))]", crowded && [
      "@container w-full min-w-0 justify-start overflow-x-auto p-2",
      "[--table-hand-step:clamp(var(--table-hand-min-step,2rem),calc((100cqi-var(--table-card-width))/var(--table-hand-gaps)),calc(var(--table-card-width)+0.4rem))]",
      "gap-0 [&>*+*]:ml-[calc(var(--table-hand-step)-var(--table-card-width))]",
    ], className)} />;
}

/** Reserves space for the raised face and focus outline inside the local hand's scroller. */
export function LocalCardHand({ className, ...props }: ComponentProps<typeof CardHand>) {
  return <CardHand {...props} crowded className={cn(
    "[--table-hand-top:calc(var(--table-card-height)/6+0.25rem)]",
    "-mt-(--table-hand-top) -mb-2 pt-(--table-hand-top) min-h-[calc(var(--table-card-height)+var(--table-hand-top)+0.5rem)]",
    "max-w-full justify-center-safe overscroll-x-contain scroll-px-2",
    className,
  )} />;
}

export function CardDeck({ count, children, label = "Baralho", className, ...props }: CardProps & { count: number }) {
  return <GameCard {...props} data-table-deck data-table-anchor="deck" label={label} className={className}>
    {children}
    <span data-table-deck-count className={cn(
      "pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-2 text-center font-bold leading-none tabular-nums text-foreground",
      count >= 100 ? "text-[calc(var(--table-card-width)*0.5)]" : "text-[calc(var(--table-card-width)*0.75)]",
    )}>{count}</span>
  </GameCard>;
}

export function CardDiscard(props: ComponentProps<"div"> & { anchor?: string }) {
  const { anchor = "discard", className, ...rest } = props;
  return <div {...rest} data-table-anchor={anchor} className={cn("relative min-w-0", className)} />;
}

export const tableCoinPileOffsets = [[5, 45], [19, 27], [32, 43], [45, 15], [50, 44], [64, 28], [69, 48], [15, 62], [36, 70], [58, 62], [69, 73]];

export function TableCoin({ src, style, className, ...props }: { src: string; style: CSSProperties; className?: string; "data-table-token"?: string }) {
  return <Image {...props} src={src} alt="" width={300} height={192} unoptimized draggable={false}
    className={cn("pointer-events-none absolute h-auto w-7 select-none", className)} style={style} />;
}

export function TokenPile({ anchor, label, className, ...props }: ComponentProps<"span"> & { anchor: string; label?: string }) {
  return <span {...props} data-table-anchor={anchor} role={label ? "img" : undefined} aria-label={label} className={cn("relative shrink-0", className)} />;
}

export function SeatSpeech({ compact, side = "top", children, contentClassName }: { contentClassName?: string; compact?: boolean; side?: "top" | "bottom" | "left" | "right"; children: ReactNode }) {
  return <div aria-live="polite" aria-atomic="true" data-speech-side={side} className={cn("pointer-events-none absolute z-10 flex",
    side === "top" && "inset-x-0 bottom-full justify-center",
    side === "bottom" && "inset-x-0 top-full justify-center",
    side === "left" && "inset-y-0 right-full w-max max-w-32 items-center",
    side === "right" && "inset-y-0 left-full w-max max-w-32 items-center",
  )}>
    {children && <div className={cn(
      "relative grid min-w-0 w-max max-w-full rounded-xl bg-contrast/12 text-foreground backdrop-blur-xl motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0",
      compact ? "gap-1 p-2" : "gap-2 p-3",
      side === "top" && (compact ? "mb-1" : "mb-2"),
      side === "bottom" && (compact ? "mt-1" : "mt-2"),
      side === "left" && (compact ? "mr-1" : "mr-2"),
      side === "right" && (compact ? "ml-1" : "ml-2"),
      contentClassName,
    )}>{children}</div>}
  </div>;
}

export function PlayerSeat({ profile, seat, current, turnHighlight = "avatar", inactive, chosen, choose, targetLabel, number, identityBadge, summary, speech, style, className, identityClassName, avatarSize, fullName, children }: {
  profile: ComponentProps<typeof ProfileAvatar>["profile"];
  seat: number;
  current?: boolean;
  turnHighlight?: "avatar" | "seat";
  inactive?: boolean;
  chosen?: boolean;
  choose?: () => void;
  targetLabel?: string;
  number?: boolean;
  style?: CSSProperties;
  identityBadge?: ReactNode;
  summary?: ReactNode;
  speech?: ReactNode;
  className?: string;
  identityClassName?: string;
  avatarSize?: ComponentProps<typeof ProfileAvatar>["size"];
  fullName?: boolean;
  children: ReactNode;
}) {
  return <div role="group" aria-label={`Jogador ${profile.name}`} aria-current={current || undefined} data-table-seat={seat} data-target-preview={chosen || undefined} style={style}
    className={cn(
      "relative grid min-w-0 justify-items-center gap-2 p-2 max-sm:gap-1 max-sm:p-0",
      turnHighlight === "seat" && "rounded-panel transition-shadow duration-300 ease-in-out motion-reduce:transition-none",
      current && turnHighlight === "seat" && "inset-shadow-[0_0_2.5rem] shadow-[0_0_0_2px] inset-shadow-brand/30 shadow-brand",
      className,
    )}>
    {speech}
    <div className={cn("flex w-full min-w-0 items-center justify-between gap-1 sm:gap-2", identityClassName)}>
      <div className="flex min-w-0 items-center gap-1 sm:gap-2">
        <ProfileAvatar profile={profile} size={avatarSize ?? "sm"} className={cn(
          "transition-[box-shadow,opacity] duration-300 motion-reduce:transition-none",
          current && turnHighlight === "avatar" && "ring-2 ring-brand", inactive && "opacity-50",
        )} />
        {number && choose && <span className="shrink-0 text-xs text-muted tabular-nums">#{seat + 1}</span>}
        <p className={cn("text-sm font-semibold", fullName ? "whitespace-nowrap" : "whitespace-nowrap")} title={profile.name}>{profile.name}</p>
        {identityBadge}
      </div>
      {summary}
    </div>
    {children}
    {choose && <PlayerTargetButton label={targetLabel ?? `Escolher ${profile.name}`} selected={!!chosen} onChoose={choose} />}
  </div>;
}

export const localCardSeatWidth = "[--table-card-width:clamp(3.75rem,14vw,6rem)]";

export function LocalPlayerSeat({ label, regionClassName, ...props }: ComponentProps<typeof PlayerSeat> & {
  label: string;
  regionClassName?: string;
}) {
  return <section aria-label={label} className={cn("pointer-events-auto max-w-full", regionClassName)}>
    <PlayerSeat {...props} />
  </section>;
}

export type TableHeader = { identity: ReactNode; controls?: ReactNode };
export function TableHeading({ header, children }: { header?: TableHeader; children?: ReactNode }) {
  if (!header && !children) return null;
  return <div data-table-header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
    <div className="flex min-w-0 flex-wrap items-center gap-2">{header?.identity}{children}</div>
    {header?.controls}
  </div>;
}
