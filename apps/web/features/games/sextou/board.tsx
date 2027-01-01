"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { sextouRowCost, sextouRowLimit, type SextouView } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { playerProfile } from "../player-name";
import { bebasNeue } from "../typography";
import { billsLabel, sextouCardLabel, SextouCard, SextouCardBack } from "./card";
import { useSextouMotion } from "./motion";

type Participants = Parameters<typeof playerProfile>[0];

/** What the table shouts about the card that has just landed. */
function shoutOf(state: SextouView) {
  const play = state.phase === "resolve" && state.active !== null ? state.plays[state.active] : undefined;
  if (!play || play.row === null) return null;
  const name = state.players[play.seat].name;
  if (play.paid && !play.low) return { title: "Sextou!", text: `${name} paga ${billsLabel(play.paid)}` };
  const row = state.rows[play.row];
  if (play.card === 69 && row.at(-2) === 67) return { title: "67, 69", text: "Na mesma mesa. A casa pede compostura." };
  if (play.card === 67) return { title: "67!", text: "Ninguém sabe explicar. Todo mundo riu." };
  if (play.card === 69) return { title: "69!", text: "Muito maduro da parte de vocês." };
  return null;
}

/**
 * Any number of cards, always centered. Wide tables use a single line and larger cards when there are fewer of them;
 * phones split into two balanced lines, so 7 become 4 and 3. Sizes follow the window height, so the table fills large
 * monitors and still fits short ones.
 */
function CardSpread({ label, count, className, children }: { label: string; count: number; className?: string; children: ReactNode }) {
  const columns = count > 5 ? Math.ceil(count / 2) : count;
  return <ul aria-label={label} style={{ "--columns": columns, "--count": count } as CSSProperties}
    className={cn("mx-auto flex w-full max-w-[calc(var(--columns)*20%)] flex-wrap justify-center gap-y-2 @2xl:max-w-none",
      "*:w-[calc(100%/var(--columns))] *:min-w-0 *:px-[3px] @2xl:*:w-[min(calc(100%/var(--count)),max(6rem,17dvh))]", className)}>{children}</ul>;
}

function Plays({ state, participants }: { state: SextouView; participants: Participants }) {
  const revealing = state.phase === "reveal";
  const [turned, setTurned] = useState(!revealing);
  useEffect(() => {
    const flip = window.setTimeout(() => setTurned(true), revealing ? 800 : 0);
    return () => window.clearTimeout(flip);
  }, [revealing]);
  return <CardSpread label="Cartas jogadas" count={state.plays.length}>
    {state.plays.map((play, index) => {
      const landed = play.row !== null, current = state.active === index;
      return <li key={play.seat} data-sextou-play={play.seat} className={cn("text-center transition-opacity", landed && !current && "opacity-30")}>
        <span data-sextou-card={play.card} data-sextou-area="play"
          className={cn("block rounded-[12%/9%]", current && "outline-3 outline-offset-2 outline-brand")}>
          {turned ? <SextouCard key="face" card={play.card} className={revealing ? "motion-safe:animate-codenames-reveal" : undefined} />
            : <SextouCardBack key="back" label={`Carta de ${state.players[play.seat].name}, virada para baixo`} />}
        </span>
        <span className={cn("mt-1.5 flex min-w-0 items-center justify-center gap-1 text-xs font-medium", current && "text-brand")}>
          <ProfileAvatar profile={playerProfile(participants, play.seat, state.players[play.seat].name)} size="xs" className="shrink-0 @max-md:hidden" />
          <span className="truncate">{state.players[play.seat].name}</span>
        </span>
      </li>;
    })}
  </CardSpread>;
}

export function SextouBoard({ state, participants, seat, pick = null, hidden = false, disabled = false, onPick, onPay }: {
  state: SextouView;
  participants: Participants;
  /** Seat of the person playing. Spectators and replays have none. */
  seat?: number;
  pick?: number | null;
  hidden?: boolean;
  disabled?: boolean;
  onPick?: (card: number) => void;
  onPay?: (row: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const play = state.active === null ? undefined : state.plays[state.active];
  const landed = state.phase === "resolve" && play && play.row !== null ? play : undefined;
  useSextouMotion(root, `${state.round}:${state.turn}:${state.phase}:${state.active}`, landed?.paid ? landed.seat : null);

  const shout = shoutOf(state);
  const paying = state.phase === "pay" && seat !== undefined && play?.seat === seat;
  const owners = new Map(state.plays.flatMap(item => item.row === null ? [] : [[item.card, item.seat] as const]));
  const showPlays = (state.phase === "reveal" || state.phase === "resolve" || state.phase === "pay") && !paying;

  return <div ref={root} className="@container relative grid min-w-0 gap-4">
    <div className="relative">
      <ol aria-label="Mesas" className="grid gap-1.5 @4xl:grid-cols-2 @4xl:gap-2">
        {state.rows.map((row, index) => {
          const cost = sextouRowCost(row);
          return <li key={index} aria-label={`Mesa ${index + 1}: ${row.length} de ${sextouRowLimit} cartas, ${billsLabel(cost)}`}
            className={cn("relative mx-auto grid w-full max-w-[max(28rem,78dvh)] grid-cols-[repeat(6,minmax(0,1fr))_minmax(2.75rem,0.8fr)] items-center gap-1 rounded-panel bg-cover-krepinho p-1.5 text-white transition-colors",
              landed?.row === index && "bg-[#8c1440]")}>
            {Array.from({ length: sextouRowLimit }, (_, slot) => {
              const card = row[slot], owner = card === undefined ? undefined : owners.get(card);
              return card === undefined ? <span key={`vaga-${slot}`} className="aspect-[400/525] rounded-[12%/9%] bg-black/20" />
                : <span key={card} data-sextou-card={card} data-sextou-area="row" className="relative z-1 block min-w-0">
                  <SextouCard card={card} />
                  {owner !== undefined && <ProfileAvatar profile={playerProfile(participants, owner, state.players[owner].name)} size="xs"
                    className="absolute -bottom-0.5 -left-0.5 aspect-square h-auto w-[40%] ring-2 ring-[#1c1220]" />}
                </span>;
            })}
            <span aria-hidden="true" className={cn(bebasNeue.className, "grid aspect-[400/525] place-items-center rounded-[12%/9%] border-2 border-dashed border-white/40 text-sm text-white/80 @md:text-lg",
              paying && "invisible")}>Paga</span>
            <span aria-hidden="true" className={cn("text-center text-xs leading-tight text-white/80", paying && "invisible")}>
              <span className={cn(bebasNeue.className, "block text-3xl leading-none text-white")}>{cost}</span>{cost === 1 ? "conta" : "contas"}
            </span>
            {paying && <Button variant="flat" disabled={disabled} onClick={() => onPay?.(index)} aria-label={`Pagar a mesa ${index + 1}, ${billsLabel(cost)}`}
              className="absolute inset-0 z-2 size-full justify-end rounded-panel border-2 border-brand bg-brand/12 pr-3 hover:bg-brand/24 focus-visible:border-white">
              <span className="rounded-full bg-brand px-3 py-1.5 text-sm text-white">Pagar {cost}</span>
            </Button>}
          </li>;
        })}
      </ol>
      {shout && <div key={`${state.turn}:${state.active}`} role="status" className="pointer-events-none absolute inset-0 z-10 grid place-items-center motion-safe:animate-sextou-shout">
        <p className="-rotate-4 rounded-panel bg-brand px-6 pt-3 pb-3 text-center text-white">
          <span className={cn(bebasNeue.className, "block text-6xl leading-none @md:text-8xl @7xl:text-9xl")}>{shout.title}</span>
          <span className="text-sm font-semibold">{shout.text}</span>
        </p>
      </div>}
    </div>

    {showPlays ? <Plays key={`${state.round}:${state.turn}`} state={state} participants={participants} />
      : state.hand.length > 0 && (state.phase === "choose" || paying) ? <CardSpread label="Sua mão" count={state.hand.length} className="pt-1.5">
        {state.hand.map(card => {
          const marked = pick === card;
          return <li key={card}>
            {hidden ? <SextouCardBack label="Carta escondida" />
              : <Button variant="flat" data-sextou-card={card} data-sextou-area="hand" aria-pressed={marked} aria-label={sextouCardLabel(card)}
                disabled={disabled || !onPick || state.phase !== "choose"} onClick={() => onPick?.(card)}
                className={cn("block h-auto w-full rounded-[12%/9%] border-0 p-0 transition-[translate] disabled:opacity-100 motion-reduce:transition-none focus-visible:ring-3 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  marked ? "-translate-y-1.5 ring-3 ring-foreground ring-offset-2 ring-offset-background" : "enabled:hover:-translate-y-1")}>
                <SextouCard card={card} labelled={false} />
              </Button>}
          </li>;
        })}
      </CardSpread> : null}
  </div>;
}
