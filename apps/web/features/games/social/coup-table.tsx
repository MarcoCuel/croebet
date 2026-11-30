import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { ArrowLeftRight, Banknote, Coins, Gift, HandCoins, MessageCircleQuestion, Shield, Skull, Sword, ThumbsUp } from "lucide-react";
import { coupActionLabels, type Choice, type SocialView } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import type { GameHistoryEntry } from "../game-history";
import type { GameTableProps } from "../game-module";
import { playerProfile } from "../player-name";
import { useCoupTableMotion } from "./coup-table-motion";

const roles = new Map([
  ["Duque", { badge: "bg-quaternary", art: "duque.png" }],
  ["Embaixador", { badge: "bg-tertiary", art: "embaixador.png" }],
  ["Capitão", { badge: "bg-secondary", art: "capitao.png" }],
  ["Condessa", { badge: "bg-brand", art: "condessa.png" }],
  ["Assassino", { badge: "bg-contrast/12", art: "assassino.png" }],
]);

function RoleBadge({ role }: { role: string }) {
  return <Badge size="sm" className={roles.get(role)?.badge}>{role}</Badge>;
}

const turnActions = [
  { id: "income", icon: Banknote, role: undefined, description: "Receba 1. 'Não pode ser bloqueado." },
  { id: "aid", icon: Gift, role: undefined, description: <>Receba 2. <RoleBadge role="Duque" /> pode bloquear.</> },
  { id: "coup", icon: Sword, role: undefined, description: "Pague 7. Escolha um jogador para perder influência. Não pode ser bloqueado." },
  { id: "tax", icon: Coins, role: "Duque", description: "Receba 3. Não pode ser bloqueado." },
  { id: "steal", icon: HandCoins, role: "Capitão", description: <>Roube 2 de outro jogador. <RoleBadge role="Capitão" /> ou <RoleBadge role="Embaixador" /> podem bloquear.</> },
  { id: "exchange", icon: ArrowLeftRight, role: "Embaixador", description: "Trocar 2 cartas com o baralho. Não pode ser bloqueado." },
  { id: "kill", icon: Skull, role: "Assassino", description: <>Pague 3 Escolha um jogador para perder influência. <RoleBadge role="Condessa" /> pode bloquear.</> },
] as const;

const turnActionIconColors: Partial<Record<(typeof turnActions)[number]["id"], string>> = {
  tax: "text-quaternary",
  steal: "text-secondary",
  exchange: "text-tertiary",
};

const legacyActionLabels = new Map([
  ["Tributo", coupActionLabels.tax],
  ["Extorsão", coupActionLabels.steal],
  ["Troca", coupActionLabels.exchange],
  ["Assassinato", coupActionLabels.kill],
]);

type Court = NonNullable<SocialView["coup"]>;
type LastPlay = NonNullable<Court["lastPlay"]>;
const completedPlayBubbleMs = 1500;

const reactionLabels: Record<LastPlay["reactions"][number]["kind"], string> = {
  accept: "Aceitou a ação",
  "accept-block": "Aceitou o bloqueio",
  challenge: "Desafiou a ação",
  "challenge-block": "Desafiou o bloqueio",
};

function CoupSpeechBubble({ play, players, seat }: {
  play?: LastPlay;
  players: SocialView["players"];
  seat: number;
}) {
  const declaration = play?.actor === seat ? play : undefined;
  const block = play?.block?.seat === seat ? play.block : undefined;
  const reaction = play?.reactions.find(entry => entry.seat === seat);
  const label = declaration && (legacyActionLabels.get(declaration.action) ?? declaration.action);
  const action = turnActions.find(entry => coupActionLabels[entry.id] === label);
  const ActionIcon = action?.icon;
  const target = declaration?.target === undefined ? undefined : players[declaration.target];
  const ReactionIcon = reaction?.kind.startsWith("accept") ? ThumbsUp : MessageCircleQuestion;
  return (
    <div aria-live="polite" aria-atomic="true" className="pointer-events-none absolute inset-x-0 bottom-full z-10 flex">
      {(declaration || block || reaction) && (
        <div className="relative mb-2 grid gap-2 rounded-xl bg-contrast/12 p-2 pr-3 text-sm text-foreground">
          <span className="sr-only">{players[seat].name}: </span>
          {declaration && (
            <span className="flex items-center gap-2">
              {ActionIcon && action && <ActionIcon aria-hidden="true" className={cn("size-4 shrink-0", turnActionIconColors[action.id] ?? "text-muted")} />}
              <span className="min-w-0 wrap-anywhere">
                {label}{target && <>{action?.id === "steal" ? " de " : " contra "}<strong>{target.name}</strong></>}
              </span>
            </span>
          )}
          {block && (
            <span className="flex flex-wrap items-center gap-1">
              <Shield aria-hidden="true" className="size-3.5 text-muted" />Bloqueou com <RoleBadge role={block.role} />
            </span>
          )}
          {reaction && (
            <span className="flex items-start gap-1.5">
              <ReactionIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
              {reactionLabels[reaction.kind]}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function formatCoupHistory(message: string, player?: string): Pick<GameHistoryEntry, "message" | "card"> {
  const event = player ? message.slice(player.length + 1) : "";
  const declaration = /^declarou (\S+?)(?= contra |\.$)/.exec(event);
  if (declaration) {
    const [, action] = declaration;
    const label = legacyActionLabels.get(action);
    if (label) {
      return { message: `${player} declarou a ação ${label}${event.slice(declaration[0].length)}` };
    }
  }

  const namedRole = /^(?:revelou |bloqueou como )(.+)\.$/.exec(event)
    ?? /^Reivindicação comprovada: (.+)\.$/.exec(message);
  const role = namedRole?.[1];
  const color = role ? roles.get(role)?.badge : undefined;
  if (!role || !color) return { message };
  return {
    message: message.startsWith("Reivindicação comprovada:")
      ? "Influência comprovada e substituída"
      : message.slice(0, -(role.length + 1)).trimEnd(),
    card: <span role="img" aria-label={role} className={cn("block", color)} />,
  };
}

const cardShape = "relative aspect-[586/888] w-(--coup-card-width) shrink-0 flex flex-col justify-between items-center pt-4 overflow-hidden";
const cardBack = "/games/coup/card.png";

function InfluenceArt({ role }: { role?: string }) {
  const art = role ? roles.get(role)?.art : undefined;
  return <span data-coup-flip className="absolute inset-0 [transform-style:preserve-3d]">
    <Image src={art ? `/games/coup/${art}` : cardBack} alt="" fill sizes="(min-width: 1200px) 92px, (min-width: 615px) 52px, 8.5vw"
      loading="eager" className="object-contain [backface-visibility:hidden]" />
    {art && <Image src={cardBack} alt="" fill sizes="(min-width: 1200px) 92px, (min-width: 615px) 52px, 8.5vw"
      className="object-contain [backface-visibility:hidden] [transform:rotateY(180deg)]" />}
  </span>;
}

function RevealedInfluences({ roles }: { roles: string[] }) {
  return roles.map((role, index) => <span key={index} role="img" aria-label={`Revelada ${role}`} data-coup-revealed
    className={cn(cardShape)}>
    <InfluenceArt role={role} />
  </span>);
}

export function CoupCoinCount({ coins }: { coins: number }) {
  return <span className="inline-flex shrink-0 items-center gap-2 text-sm font-semibold tabular-nums text-quaternary">
    <Coins className="size-4" aria-hidden="true" />{coins}
    <span className="sr-only"> {coins === 1 ? "moeda" : "moedas"}</span>
  </span>;
}

const seatPositions: readonly (readonly [row: number, column: number])[][] = [
  [],
  [[1, 5]],
  [[1, 2], [1, 8]],
  [[2, 1], [1, 5], [2, 9]],
  [[2, 1], [1, 3], [1, 7], [2, 9]],
  [[2, 1], [1, 1], [1, 5], [1, 9], [2, 9]],
  [[3, 1], [2, 1], [1, 3], [1, 7], [2, 9], [3, 9]],
];
const treasuryCoins = [[5, 45], [19, 27], [32, 43], [45, 15], [50, 44], [64, 28], [69, 48], [15, 62], [36, 70], [58, 62], [69, 73]];
function CoinPiece({ style }: { style: CSSProperties }) {
  return <Image src="/games/coup/coin.png" alt="" width={300} height={192} unoptimized
    className="pointer-events-none absolute h-auto w-7 select-none" style={style} />;
}

function CoupSeat({ state, participants, seat, coins, playing, play, children }: {
  state: SocialView;
  participants: Parameters<typeof playerProfile>[0];
  seat: number;
  coins: number;
  playing: boolean;
  play?: LastPlay;
  children: ReactNode;
}) {
  const player = state.players[seat];
  const current = playing && state.turn === seat;
  const profile = playerProfile(participants, seat, player.name);
  return (
    <div aria-current={current || undefined} className="relative grid min-w-0 justify-items-center gap-2">
      <CoupSpeechBubble play={play} players={state.players} seat={seat} />
      <div className="flex w-full min-w-0 items-center justify-between gap-1 [contain:inline-size] sm:gap-2">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <ProfileAvatar profile={profile} className={cn("size-4 shrink-0 sm:size-7", current && "ring-2 ring-brand", !player.active && "opacity-50")} />
          <p className="truncate text-xs font-semibold sm:text-sm" title={player.name}>{player.name}</p>
        </div>
        <CoupCoinCount coins={coins} />
      </div>
      <div className="flex items-end justify-center gap-1">
        <span aria-hidden="true" data-coup-coins={seat} className="relative h-10 w-7 shrink-0">
          {Array.from({ length: Math.min(coins, 6) }, (_, index) =>
            <CoinPiece key={index} style={{ bottom: 2 + index * 5 }} />)}
        </span>
        <div data-coup-seat={seat} className="flex justify-center gap-2">{children}</div>
      </div>
    </div>
  );
}

export function CoupTable({ state, court, participants, ownSeat, playing, animateCards, busy, play, replayControls, reactionClock }: {
  state: SocialView;
  court: Court;
  participants: Parameters<typeof playerProfile>[0];
  ownSeat?: number;
  playing: boolean;
  animateCards: boolean;
  busy: boolean;
  play?: GameTableProps["play"];
  replayControls?: GameTableProps["replayControls"];
  reactionClock?: ReactNode;
}) {
  const guideId = useId();
  const boardRef = useRef<HTMLElement>(null);
  const proof = court.cardEvents?.find(event => event.kind === "proof");
  useCoupTableMotion(boardRef, court, state.step, ownSeat, animateCards);
  const [targetPrompt, setTargetPrompt] = useState<{ step: number; action: string }>();
  const [bubbleStep, setBubbleStep] = useState({ step: state.step, showCompleted: false });
  if (bubbleStep.step !== state.step) {
    setBubbleStep({
      step: state.step,
      showCompleted: playing && state.phase === "action" && state.step === bubbleStep.step + 1,
    });
  }
  useEffect(() => {
    if (!bubbleStep.showCompleted) return;
    const timer = window.setTimeout(() => {
      setBubbleStep(current => current === bubbleStep ? { ...current, showCompleted: false } : current);
    }, completedPlayBubbleMs);
    return () => window.clearTimeout(timer);
  }, [bubbleStep]);
  const choices = playing && play && ownSeat !== undefined ? state.choices : [];
  const onTurn = state.phase === "action" && choices.length > 0;
  const action = onTurn && targetPrompt?.step === state.step ? turnActions.find(entry => entry.id === targetPrompt.action) : undefined;
  const targets = action ? choices.filter(choice => choice.key.startsWith(action.id + ":")) : [];
  const responses = state.phase === "action" ? [] : choices.filter(choice => !choice.key.startsWith("card:"));
  const answeringChallenge = state.phase === "answer-challenge";
  const pending = court.pending;
  const visiblePlay = pending
    ? court.lastPlay ?? { ...pending, reactions: [] }
    : playing && bubbleStep.showCompleted ? court.lastPlay : undefined;
  const choose = (choice: Choice) => {
    if (play && ownSeat !== undefined && !busy) {
      void play({ type: "social-choice", game: "coup", seat: ownSeat, key: choice.key });
    }
  };
  const turnName = state.players[state.turn].name;
  const waiting = playing && !choices.length;
  let status = state.heading;
  if (onTurn) {
    status = action && targets.length ? `Escolha o alvo · ${coupActionLabels[action.id]}` : "Sua vez";
  } else if (state.phase === "action" && waiting) {
    status = `Vez de ${turnName}`;
  } else if (answeringChallenge) {
    status = !choices.length ? `Aguardando ${turnName} responder ao desafio`
      : responses.length ? "Comprove ou escolha uma carta para perder" : "Escolha uma carta para perder";
  } else if (state.phase === "loss") {
    status = waiting ? `${turnName} vai revelar uma carta` : "Escolha uma carta para revelar";
  } else if (state.phase === "exchange") {
    status = waiting ? `${turnName} vai devolver cartas` : "Escolha uma carta para devolver";
  } else if (pending) {
    const label = legacyActionLabels.get(pending.action) ?? pending.action;
    const target = pending.target === undefined ? "" : ` contra ${pending.target === ownSeat ? "você" : state.players[pending.target].name}`;
    const context = pending.block
      ? `${state.players[pending.block.seat].name} bloqueou ${label}`
      : `${state.players[pending.actor].name} · ${label}${target}`;
    const waitingFor = state.deadline === null ? turnName : "respostas";
    status = waiting ? `${context} · aguardando ${waitingFor}` : context;
  }

  const ownPlayer = ownSeat === undefined ? undefined : court.seats[ownSeat];
  const otherSeats = Array.from({ length: court.seats.length - Number(ownSeat !== undefined) }, (_, index) =>
    (index + (ownSeat === undefined ? 0 : ownSeat + 1)) % court.seats.length);
  const hand = ownSeat !== undefined && ownPlayer ? (
    <section aria-label="Sua mão" className="pointer-events-auto max-w-full">
      <CoupSeat state={state} participants={participants} seat={ownSeat} coins={ownPlayer.coins} playing={playing} play={visiblePlay}>
        {court.ownHand.map((role, index) => {
          const choice = choices.find(option => option.key === `card:${index}`);
          return choice ? (
            <Button key={index} variant="flat" aria-label={answeringChallenge ? `Perder ${role}` : role} data-coup-hidden disabled={busy} onClick={() => choose(choice)}
              className={cn(cardShape, "p-0 enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:ring-2 focus-visible:ring-secondary")}>
              <InfluenceArt role={role} />
            </Button>
          ) : <span key={index} role="img" aria-label={role} data-coup-hidden className={cardShape}><InfluenceArt role={role} /></span>;
        })}
        <RevealedInfluences roles={ownPlayer.revealed} />
      </CoupSeat>
    </section>
  ) : undefined;

  return (
    <section ref={boardRef} aria-label="Mesa de influências" className="@container/coup relative min-w-0">
      <div className={cn("grid min-w-0 gap-4 [--coup-card-width:clamp(1.75rem,min(8.5vw,11dvh),3.25rem)] @[66rem]/coup:[--coup-card-width:clamp(3.25rem,min(5vw,11dvh),5.75rem)]",
        playing && "pb-56 sm:pb-60 @[47rem]/coup:pb-0")}>
        <div className="grid min-w-0 items-start gap-4 @[47rem]/coup:grid-cols-[clamp(15rem,25cqi,18rem)_minmax(0,1fr)]">
          <div className={cn("min-w-0 @[47rem]/coup:col-start-2 @[47rem]/coup:row-start-1",
            playing && "min-h-[calc(100dvh-var(--header-height))] @[47rem]/coup:min-h-0")}>
            <div className={cn("relative grid min-h-72 w-full grid-cols-12 grid-rows-[auto_1fr_auto] items-center gap-y-6 px-1 py-14",
              playing && "min-h-[max(19rem,calc(100dvh-22rem))] @[47rem]/coup:min-h-[max(25rem,calc(100dvh-12.5rem))]")}>
              <div aria-hidden="true" data-coup-surface className="pointer-events-none absolute inset-x-[4%] top-[10%] bottom-0 my-auto max-h-[min(74cqi,18rem)] rounded-full @[47rem]/coup:top-[20%] @[47rem]/coup:max-h-none bg-contrast/6" />
              <ul aria-label="Assentos da mesa" role="list" className="contents">
                {otherSeats.map((seat, index) => {
                  const { coins, hiddenCount, revealed } = court.seats[seat];
                  const [row, column] = seatPositions[otherSeats.length][index];
                  return (
                    <li key={seat} style={{ gridRow: row, gridColumn: `${column} / span 4` }} className={cn("relative z-10 grid w-full min-w-0 justify-items-center", row === 1 && "translate-y-5 @[47rem]/coup:translate-y-0")}>
                      <CoupSeat state={state} participants={participants} seat={seat} coins={coins} playing={playing} play={visiblePlay}>
                        {Array.from({ length: hiddenCount }, (_, index) => <span key={index} role="img" aria-label="Oculta" data-coup-hidden className={cardShape}>
                          <InfluenceArt />
                        </span>)}
                        <RevealedInfluences roles={revealed} />
                      </CoupSeat>
                    </li>
                  );
                })}
              </ul>
              <div className="relative col-start-5 col-end-9 row-start-2 flex items-center justify-center gap-2 sm:gap-4">
                <div className="grid shrink-0 justify-items-center gap-1 font-medium">
                  <span role="img" aria-label="Baralho" data-coup-deck className={cardShape}>
                    <InfluenceArt />
                    <div  className="relative z-2 opacity-60">Baralho</div>
                    <div className="relative z-2 text-8xl -mb-4">{court.deckCount} </div>
                  </span>
                </div>
                <div className="grid shrink-0 justify-items-center gap-1 text-xs text-muted">
                  <div role="img" aria-label="Tesouro da corte" data-coup-treasury className="relative h-10 w-10 sm:h-20 sm:w-16">
                    {treasuryCoins.map(([x, y]) => <CoinPiece key={`${x},${y}`} style={{ left: `${x}%`, top: `${y}%` }} />)}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div>
            <section id={guideId} aria-labelledby={`${guideId}-title`} data-lenis-prevent
              className={playing ? "@[47rem]/coup:max-h-[calc(100dvh-var(--header-height)-1.5rem)] @[47rem]/coup:overflow-y-auto" : undefined}>
              <h2 id={`${guideId}-title`} className="text-sm text-muted mb-4">Ações do turno</h2>
              <ul className="grid gap-2">
                {turnActions.map(({ id, role, icon: Icon, description }) => {
                  const eligibleTargets = onTurn ? choices.filter(choice => choice.key.startsWith(id + ":")) : [];
                  const direct = eligibleTargets.length === 1
                    ? eligibleTargets[0]
                    : onTurn && choices.find(choice => choice.key === id);
                  const targeted = eligibleTargets.length > 1;
                  const disabled = busy || (!direct && !targeted);
                  const selected = action?.id === id;
                  return (
                    <li key={id}>
                      <Button variant="flat" disabled={disabled}
                        aria-pressed={targeted ? selected : undefined}
                        onClick={() => {
                          if (direct) choose(direct);
                          else setTargetPrompt(selected ? undefined : { step: state.step, action: id });
                        }}
                        className={cn("grid w-full grid-cols-[3rem_minmax(0,1fr)] items-start gap-2 rounded-xl p-2 text-left text-foreground disabled:opacity-100 motion-reduce:transition-none",
                          "enabled:cursor-pointer enabled:hover:border-secondary/50 enabled:hover:bg-contrast/6 focus-visible:border-secondary",
                          selected ? "border-secondary/60 bg-secondary/12" : "bg-contrast/6")}>
                        <span className="grid h-full place-items-center">
                          <Icon className={cn("size-8", turnActionIconColors[id] ?? "text-muted", disabled ? "opacity-50" : "opacity-100")} aria-hidden="true" />
                        </span>
                        <span className="grid min-w-0 gap-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-sm font-semibold">{coupActionLabels[id]}</span>
                            {role && <RoleBadge role={role} />}
                          </span>
                          <span className="text-xs font-normal text-muted">{description}</span>
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
        <div aria-hidden="true" data-coup-motion-layer className="pointer-events-none absolute inset-0 z-40" />
        {proof && <span aria-hidden="true" data-coup-proof className={cn(cardShape, "pointer-events-none invisible absolute top-0 left-0 z-40")}>
          <InfluenceArt role={proof.role} />
        </span>}
        <GameActionBar contained={!playing} above={hand} inlineStatus={!replayControls} wide={Boolean(replayControls)} status={status}>
          {replayControls}
          {reactionClock}
          {targets.length > 0 && <div role="group" aria-label="Alvos disponíveis" className="flex min-w-0 max-w-full flex-wrap justify-center gap-1.5">
            {targets.map(choice => (
              <Button size="sm" key={choice.key} variant="secondary" className="max-w-full wrap-anywhere" disabled={busy} onClick={() => choose(choice)}>
                <span className="min-w-0">{state.players[Number(choice.key.split(":")[1])].name}</span>
              </Button>
            ))}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setTargetPrompt(undefined)}>Cancelar</Button>
          </div>}
          {responses.length > 0 && <div role="group" aria-label="Respostas à jogada" className="flex min-w-0 max-w-full flex-wrap justify-center gap-1.5">
            {responses.map(choice => {
              const [kind, argument] = choice.key.split("@", 1)[0].split(":");
              const blockRole = kind === "block" ? argument : undefined;
              const challengeRole = kind === "challenge" ? pending?.block?.role ?? pending?.role : undefined;
              const proving = kind === "prove";
              const role = blockRole ?? challengeRole ?? (proving ? choice.label : undefined);
              return (
                <Button size="sm" key={choice.key} variant={kind === "pass" ? "default" : "secondary"} disabled={busy} onClick={() => choose(choice)}>
                  {kind === "pass" ? "Aceitar" : blockRole ? "Bloquear com" : proving ? "Comprovar" : choice.label}
                  {role && <> <RoleBadge role={role} /></>}
                </Button>
              );
            })}
          </div>}
          {playing && (
            <Button size="sm" variant="secondary" asChild className="@[47rem]/coup:hidden">
              <a href={`#${guideId}`}>Ver ações</a>
            </Button>
          )}
        </GameActionBar>
      </div>
    </section>
  );
}
