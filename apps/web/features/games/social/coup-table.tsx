import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Image from "next/image";
import { ArrowLeftRight, Banknote, Coins, Gift, HandCoins, MessageCircleQuestion, PanelLeftClose, PanelLeftOpen, Shield, Skull, Sword, ThumbsUp } from "lucide-react";
import { coupActionLabels, type Choice, type SocialView } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import type { GameHistoryEntry } from "../game-history";
import type { GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import { PlayerTargetButton, TargetPicker, type PlayerTargetSelection } from "../player-target-picker";
import { shortcutLabel, useGameActionBar } from "../use-game-action-bar";
import { useStoredFlag } from "../use-stored-flag";
import { playerProfile } from "../player-name";
import { useCoupTableMotion } from "./coup-table-motion";

const roles = new Map([
  ["Duque", { badge: "bg-quaternary", art: "/games/coup/duque.png" }],
  ["Embaixador", { badge: "bg-tertiary", art: "/games/coup/embaixador.png" }],
  ["Capitão", { badge: "bg-secondary", art: "/games/coup/capitao.png" }],
  ["Condessa", { badge: "bg-brand", art: "/games/coup/condessa.png" }],
  ["Assassino", { badge: "bg-[#795037]", art: "/games/coup/assassino.png" }],
]);

function RoleBadge({ role }: { role: string }) {
  return <Badge size="sm" className={roles.get(role)?.badge}>{role}</Badge>;
}

const turnActions = [
  { id: "income", defaultKey: "D", icon: Banknote, role: undefined, speech: "Eu pego 1 moeda", description: "Pegue 1 moeda. Ninguém pode bloquear." },
  { id: "aid", defaultKey: "F", icon: Gift, role: undefined, speech: "Eu peço ajuda externa", description: <>Pegue 2 moedas. <RoleBadge role="Duque" /> pode bloquear.</> },
  { id: "coup", defaultKey: "G", icon: Sword, role: undefined, speech: "Eu dou um golpe em", description: "Pague 7 moedas para tirar uma influência. Ninguém pode bloquear." },
  { id: "tax", defaultKey: "I", icon: Coins, role: "Duque", speech: "Eu cobro imposto", description: "Pegue 3 moedas. Ninguém pode bloquear." },
  { id: "steal", defaultKey: "R", icon: HandCoins, role: "Capitão", speech: "Eu vou roubar de", description: <>Roube até 2 moedas. <RoleBadge role="Capitão" /> ou <RoleBadge role="Embaixador" /> podem bloquear.</> },
  { id: "exchange", defaultKey: "T", icon: ArrowLeftRight, role: "Embaixador", speech: "Eu vou trocar minhas cartas", description: "Compre 2 cartas e devolva 2 ao baralho. Ninguém pode bloquear." },
  { id: "kill", defaultKey: "A", icon: Skull, role: "Assassino", speech: "Eu vou assassinar", description: <>Pague 3 moedas para tirar uma influência. <RoleBadge role="Condessa" /> pode bloquear.</> },
] as const;

const responseShortcuts = [
  { id: "pass", label: "Eu permito", defaultKey: "Enter" },
  { id: "challenge", label: "Eu duvido", defaultKey: "Q" },
  { id: "block:Duque", label: "Eu bloqueio com Duque" },
  { id: "block:Capitão", label: "Eu bloqueio com Capitão" },
  { id: "block:Embaixador", label: "Eu bloqueio com Embaixador" },
  { id: "block:Condessa", label: "Eu bloqueio com Condessa" },
  { id: "prove", label: "Eu mostro minha carta", defaultKey: "P" },
  { id: "card:0", label: "Primeira carta", defaultKey: "1" },
  { id: "card:1", label: "Segunda carta", defaultKey: "2" },
  { id: "card:2", label: "Terceira carta", defaultKey: "3" },
  { id: "card:3", label: "Quarta carta", defaultKey: "4" },
];

function responseShortcutId(choice: Choice) {
  const key = choice.key.split("@", 1)[0];
  return key.startsWith("prove:") ? "prove" : key;
}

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

function findTurnAction(label: string) {
  return turnActions.find(entry => coupActionLabels[entry.id] === (legacyActionLabels.get(label) ?? label));
}

function challengePhrase(role: string) {
  return `Eu duvido que você tenha ${role === "Condessa" ? "uma" : "um"}`;
}

function reactionSpeech(kind: LastPlay["reactions"][number]["kind"], play: LastPlay) {
  if (kind === "accept") return "Eu permito";
  if (kind === "accept-block") return "Eu aceito o bloqueio";
  const counter = kind === "challenge-block";
  const role = counter ? play.block?.role : play.role ?? findTurnAction(play.action)?.role;
  if (role) return <>{challengePhrase(role)} <RoleBadge role={role} />!</>;
  return counter ? "Eu duvido desse bloqueio!" : "Eu duvido!";
}

function CoupSpeechBubble({ play, players, seat, compact }: {
  play?: LastPlay;
  players: SocialView["players"];
  seat: number;
  compact?: boolean;
}) {
  const declaration = play?.actor === seat ? play : undefined;
  const block = play?.block?.seat === seat ? play.block : undefined;
  const reaction = play?.reactions.find(entry => entry.seat === seat && !entry.timedOut);
  const action = declaration && findTurnAction(declaration.action);
  const ActionIcon = action?.icon;
  const target = declaration?.target === undefined ? undefined : players[declaration.target];
  const ReactionIcon = reaction?.kind.startsWith("accept") ? ThumbsUp : MessageCircleQuestion;
  return (
    <div aria-live="polite" aria-atomic="true" className="pointer-events-none absolute inset-x-0 bottom-full z-10 flex justify-center">
      {(declaration || block || reaction) && (
        <div className={cn("relative grid min-w-0 w-max max-w-full rounded-xl bg-contrast/12 text-foreground backdrop-blur-xl motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:starting:translate-y-1 motion-safe:starting:opacity-0",
          compact ? "mb-1 gap-0.5 px-2 py-1 text-[0.6875rem] leading-3.5" : "mb-2 gap-2 p-2 pr-3 text-sm")}>
          <span className="sr-only">{players[seat].name}: </span>
          {declaration && (
            <span className={cn("flex items-center", compact ? "gap-1" : "gap-2")}>
              {ActionIcon && action && <ActionIcon aria-hidden="true" className={cn("shrink-0", compact ? "size-3.5" : "size-4", turnActionIconColors[action.id] ?? "text-muted")} />}
              <span className="min-w-0 break-words">
                {action?.speech ?? `Eu declaro ${declaration.action}`}{target && <> <strong>{target.name}</strong></>}
              </span>
            </span>
          )}
          {block && (
            <span className={cn("flex items-center gap-1", compact ? "whitespace-nowrap" : "flex-wrap")}>
              <Shield aria-hidden="true" className={cn("text-muted", compact ? "size-3 shrink-0" : "size-3.5")} />
              {compact ? <span className="sr-only">Eu bloqueio com</span> : "Eu bloqueio com"} <RoleBadge role={block.role} />
            </span>
          )}
          {play && reaction && (
            <span className={cn("flex items-center", compact ? "gap-1" : "gap-2")}>
              <ReactionIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted" />
              <span className="min-w-0 break-words">{reactionSpeech(reaction.kind, play)}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const historyActionNames = {
  income: "a renda",
  aid: "a ajuda externa",
  coup: "o golpe",
  tax: "o imposto",
  steal: "o roubo",
  exchange: "a troca de cartas",
  kill: "o assassinato",
} as const;

export function formatCoupHistory(message: string, player?: string): Pick<GameHistoryEntry, "message" | "card"> {
  const event = player ? message.slice(player.length + 1) : "";
  const challenge = /^desafiou (o bloqueio|a ação) de (.+) e contestou o papel: .+\.$/.exec(event);
  if (challenge) {
    const [, subject, target] = challenge;
    const description = subject === "o bloqueio" ? "do bloqueio" : "da ação";
    return { message: `${player} duvidou ${description} de ${target}.` };
  }

  const confirmedBlock = /^manteve o bloqueio contra (.+) \([^)]+\)\.$/.exec(event);
  if (confirmedBlock) {
    return { message: `O bloqueio de ${player} contra ${confirmedBlock[1]} valeu.` };
  }

  const actionReaction = /^(permitiu|deixou passar) a ação de (.+) \(([^)]+)\)(?: por tempo esgotado)?\.$/.exec(event);
  if (actionReaction) {
    const [, reaction, target, label] = actionReaction;
    const action = findTurnAction(label);
    if (action) {
      const subject = `${historyActionNames[action.id]} de ${target}`;
      return {
        message: reaction === "permitiu"
          ? `${player} permitiu ${subject}.`
          : `${player} deixou ${subject} passar por falta de tempo.`,
      };
    }
  }

  const blockTimeout = /^deixou passar o bloqueio de (.+) por tempo esgotado\.$/.exec(event);
  if (blockTimeout) {
    return { message: `${player} deixou o bloqueio de ${blockTimeout[1]} passar por falta de tempo.` };
  }

  const block = /^bloqueou a ação de (.+) \(([^)]+)\) com ([^ ]+)\.$/.exec(event);
  if (block) {
    const [, target, label, role] = block;
    const action = findTurnAction(label);
    if (action?.id === "aid") message = `${player} bloqueou a Ajuda externa de ${target} com ${role}.`;
    if (action?.id === "steal" || action?.id === "kill") message = `${player} se defendeu de ${target} com ${role}.`;
  }

  const proof = /^venceu o desafio de (.+) e trocou a carta que mostrou: (.+)\.$/.exec(event);
  const declaration = /^declarou (?:a ação )?(.+?)(?: contra (.+))?\.$/.exec(event);
  if (declaration) {
    const [, label, target] = declaration;
    const action = findTurnAction(label);
    if (action) {
      const descriptions = {
        income: "pediu Renda",
        aid: "pediu Ajuda externa",
        tax: "cobrou Imposto",
        exchange: "pediu para trocar cartas",
        steal: `tentou roubar de ${target}`,
        kill: `tentou assassinar ${target}`,
        coup: `deu um golpe em ${target}`,
      };
      if (target || !["steal", "kill", "coup"].includes(action.id)) {
        const text = `${player} ${descriptions[action.id]}`;
        message = action.role ? `${text} como ${action.role}.` : `${text}.`;
      }
    }
  }

  const legacyLoss = /^revelou (.+)\.$/.exec(event);
  const legacyBlock = /^bloqueou como (.+)\.$/.exec(event);
  const legacyProof = /^Reivindicação comprovada: (.+)\.$/.exec(message);
  const role = legacyLoss?.[1] ?? legacyBlock?.[1] ?? legacyProof?.[1] ?? proof?.[2]
    ?? / (?:como|com) ([^ ]+)\.$/.exec(message)?.[1]
    ?? /^perdeu uma influência: (.+)\.$/.exec(event)?.[1];
  const art = role ? roles.get(role)?.art : undefined;
  if (!role || !art) return { message };
  const description = legacyLoss ? `${player} perdeu uma influência`
    : legacyBlock ? `${player} bloqueou com`
    : legacyProof ? "A influência mostrada no desafio foi trocada"
    : proof ? `${player} venceu o desafio de ${proof[1]} e trocou a carta`
    : message.slice(0, -(role.length + 1)).trimEnd().replace(/:$/, "");
  return {
    message: description,
    card: <Image src={art} alt={role} width={36} height={56} unoptimized className="block object-contain" />,
  };
}

const cardShape = "relative aspect-[586/888] w-(--coup-card-width) shrink-0 flex flex-col justify-between items-center pt-4 overflow-hidden rounded-lg [perspective:700px]";
const cardFace = "absolute inset-0 overflow-hidden rounded-[inherit] [backface-visibility:hidden] after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-contrast/15";
const cardBack = "/games/coup/card.png";

function InfluenceArt({ role }: { role?: string }) {
  const art = role ? roles.get(role)?.art : undefined;
  return <span data-coup-flip className="absolute inset-0 rounded-[inherit] [transform-style:preserve-3d]">
    <span className={cardFace}>
      <Image src={art ?? cardBack} alt="" fill unoptimized loading="eager" className="object-contain" />
    </span>
    {art && <span className={cn(cardFace, "[transform:rotateY(180deg)]")}>
      <Image src={cardBack} alt="" fill unoptimized className="object-contain" />
    </span>}
  </span>;
}

function RevealedInfluences({ roles }: { roles: string[] }) {
  return roles.map((role, index) => {
    const label = `${role} · Influência perdida`;
    return <span key={index} role="img" aria-label={label} title={label} data-coup-revealed className={cardShape}>
      <InfluenceArt role={role} />
      <span aria-hidden="true" data-coup-loss-marker className="absolute inset-0 grid place-items-center">
        <span className="rounded-full bg-background/80 p-3 text-foreground max-sm:p-1.5">
          <Skull className="size-4" />
        </span>
      </span>
    </span>;
  });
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
const expandedSeatPositions: Record<number, readonly (readonly [row: number, column: number])[]> = {
  6: [[3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9]],
  7: [[3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9]],
  8: [[4, 1], [3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9], [4, 9]],
  9: [[4, 1], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 9]],
  10: [[4, 1], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 9], [4, 5]],
};
const treasuryCoins = [[5, 45], [19, 27], [32, 43], [45, 15], [50, 44], [64, 28], [69, 48], [15, 62], [36, 70], [58, 62], [69, 73]];
function CoinPiece({ style }: { style: CSSProperties }) {
  return <Image src="/games/coup/coin.png" alt="" width={300} height={192} unoptimized
    className="pointer-events-none absolute h-auto w-7 select-none" style={style} />;
}

function CoupSeat({ state, participants, seat, coins, stacked, playing, play, targeting, compact, children }: {
  state: SocialView;
  participants: Parameters<typeof playerProfile>[0];
  seat: number;
  coins: number;
  stacked: boolean;
  playing: boolean;
  play?: LastPlay;
  targeting?: PlayerTargetSelection;
  compact?: boolean;
  children: ReactNode;
}) {
  const player = state.players[seat];
  const current = playing && state.turn === seat;
  const profile = playerProfile(participants, seat, player.name);
  const target = targeting?.seats.includes(seat) ? targeting : undefined;
  return (
    <div aria-current={current || undefined} data-target-preview={targeting?.selected === seat || undefined}
      className={cn("relative grid min-w-0 justify-items-center max-sm:gap-1 max-sm:p-0", compact ? "w-full max-w-48 gap-1 p-1" : "gap-2 p-2")}>
      <CoupSpeechBubble play={play} players={state.players} seat={seat} compact={compact} />
      <div className="flex w-full min-w-0 items-center justify-between gap-1 [contain:inline-size] max-sm:[&>span]:leading-4 sm:gap-2">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <ProfileAvatar profile={profile} className={cn("size-4 shrink-0 transition-[box-shadow,opacity] duration-300 motion-reduce:transition-none sm:size-7", current && "ring-2 ring-brand", !player.active && "opacity-50")} />
          {target && <span className="shrink-0 text-xs text-muted tabular-nums">#{seat + 1}</span>}
          <p className="truncate text-xs font-semibold sm:text-sm" title={player.name}>{player.name}</p>
        </div>
        <CoupCoinCount coins={coins} />
      </div>
      <div className="flex items-end justify-center gap-1">
        <span aria-hidden="true" data-coup-coins={seat} className={cn("relative w-8 shrink-0 max-sm:absolute max-sm:bottom-0 max-sm:w-0 max-sm:[&>img]:hidden", compact && "w-4 sm:w-7 [&>img]:w-5 sm:[&>img]:w-6")}>
          {Array.from({ length: Math.min(coins, 6) }, (_, index) =>
            <CoinPiece key={index} style={{ bottom: 2 + index * 5 }} />)}
        </span>
        <div data-coup-seat={seat} className={cn("flex min-w-[calc(var(--coup-card-width)*2+0.5rem)] justify-center gap-2 max-sm:min-w-[calc(var(--coup-card-width)*2+0.25rem)] max-sm:gap-1",
          stacked && "[&>[data-coup-hidden]:not(:first-child)]:ml-[calc(-1rem*var(--coup-card-overlap))]")}>
          {children}
        </div>
      </div>
      {target && <PlayerTargetButton label={`Escolher ${player.name}`} selected={target.selected === seat} onChoose={() => target.choose(seat)} />}
    </div>
  );
}

export function CoupTable({ state, court, name, participants, ownSeat, playing, replaying, busy, play, replayControls,
  reactionClock, history, header, renderPlayers, onAnimating, timeScale, resultControl }: {
  state: SocialView;
  court: Court;
  name: string;
  participants: Parameters<typeof playerProfile>[0];
  ownSeat?: number;
  playing: boolean;
  replaying: boolean;
  busy: boolean;
  play?: GameTableProps["play"];
  replayControls?: GameTableProps["replayControls"];
  resultControl?: ReactNode;
  reactionClock?: ReactNode;
  history: GameHistoryEntry[];
  header?: ReactNode;
  onAnimating?: GameTableProps["onAnimating"];
  timeScale: number;
  renderPlayers: (targeting?: PlayerTargetSelection) => ReactNode;
}) {
  const guideId = useId();
  const [guideReduced, setGuideReduced] = useStoredFlag("croebet:coup:guide-reduced", false);
  const boardRef = useRef<HTMLElement>(null);
  const playAreaRef = useRef<HTMLDivElement>(null);
  const proof = court.cardEvents?.find(event => event.kind === "proof");
  const liveLayout = !replaying && (playing || state.phase === "over");
  useCoupTableMotion(boardRef, court, state, ownSeat, liveLayout || replaying, onAnimating, timeScale);
  const [targetPrompt, setTargetPrompt] = useState<{ step: number; action: string; selected: number | null }>();
  if (targetPrompt && targetPrompt.step !== state.step) setTargetPrompt(undefined);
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
  const targets = new Map<number, Choice>();
  if (action && !busy) {
    for (const choice of choices) {
      if (choice.key.startsWith(action.id + ":")) targets.set(Number(choice.key.split(":")[1]), choice);
    }
  }
  const answeringChallenge = state.phase === "answer-challenge";
  const responses = state.phase === "action" ? []
    : answeringChallenge ? choices
    : choices.filter(choice => !choice.key.startsWith("card:"));
  const pending = court.pending;
  const visiblePlay = pending
    ? court.lastPlay ?? { ...pending, reactions: [] }
    : playing && bubbleStep.showCompleted ? court.lastPlay : undefined;
  const choose = (choice: Choice) => {
    if (play && ownSeat !== undefined && !busy) {
      void play({ type: "social-choice", game: "coup", seat: ownSeat, key: choice.key });
    }
  };
  const targeting: PlayerTargetSelection | undefined = targets.size > 0 ? {
    seats: [...targets.keys()],
    selected: targetPrompt?.selected ?? null,
    choose: seat => {
      const choice = targets.get(seat);
      if (choice) {
        setTargetPrompt(undefined);
        choose(choice);
      }
    },
  } : undefined;
  const cancelTarget = () => setTargetPrompt(undefined);
  const actions = turnActions.map(entry => {
    const options = onTurn ? choices.filter(choice => choice.key.startsWith(entry.id + ":")) : [];
    const direct = options.length === 1 ? options[0] : onTurn && choices.find(choice => choice.key === entry.id);
    const targeted = options.length > 1;
    const selected = action?.id === entry.id;
    const available = Boolean(direct || targeted);
    const run = busy || !available ? undefined : () => {
      if (direct) {
        setTargetPrompt(undefined);
        choose(direct);
      } else setTargetPrompt(selected ? undefined : { step: state.step, action: entry.id, selected: null });
    };
    return { ...entry, available, targeted, selected, run };
  });
  const settings = useGameActionBar("coup", [
    ...actions.map(({ id, defaultKey, run }) => ({ id, label: coupActionLabels[id], defaultKey, run: targeting ? undefined : run })),
    ...responseShortcuts.map(shortcut => {
      const choice = !busy && choices.find(option => responseShortcutId(option) === shortcut.id);
      return { ...shortcut, run: choice ? () => choose(choice) : undefined };
    }),
    { id: "cancel", label: "Cancelar seleção", defaultKey: "Escape", run: targeting ? cancelTarget : undefined },
  ]);
  const canConfigure = playing && !!play && ownSeat !== undefined;
  const shortcut = (id: string) => settings.shortcuts.find(entry => entry.id === id)?.key;
  const playerLabel = (seat: number) => <GameActionPlayer profile={playerProfile(participants, seat, state.players[seat].name)} />;
  const turnPlayer = playerLabel(state.turn);
  const lastInfluence = court.seats[state.turn].hiddenCount === 1;
  const waiting = playing && !choices.length;
  const targetStatus = action ? `Quem vai ser o alvo? · ${coupActionLabels[action.id]}` : "";
  let status: ReactNode = state.heading;
  if (onTurn) {
    status = targeting ? targetStatus : "Sua vez. Qual é a jogada?";
  } else if (state.phase === "action") {
    status = <>Vez de {turnPlayer}</>;
  } else if (state.phase === "over" && state.winners.length === 1) {
    status = <>{playerLabel(state.winners[0])} venceu a partida.</>;
  } else if (answeringChallenge) {
    const challenge = visiblePlay?.reactions.find(reaction => reaction.kind === (pending?.block ? "challenge-block" : "challenge"));
    if (choices.length) status = challenge ? <>{playerLabel(challenge.seat)} desafiou você.</> : "Desafiaram você.";
    else status = lastInfluence ? <>Resolvendo o desafio de {turnPlayer}.</> : <>{turnPlayer} precisa responder ao desafio.</>;
  } else if (state.phase === "loss") {
    if (choices.length) status = "Qual carta você vai perder?";
    else status = lastInfluence ? <>{turnPlayer} vai revelar a última influência.</> : <>{turnPlayer} precisa revelar uma carta.</>;
  } else if (state.phase === "exchange") {
    status = choices.length ? "Qual carta você vai devolver?" : <>{turnPlayer} está trocando cartas.</>;
  } else if (pending) {
    const target = pending.target === ownSeat && ownSeat !== undefined ? "você"
      : pending.target === undefined ? "alguém" : playerLabel(pending.target);
    const actor = playerLabel(pending.actor);
    const intent = {
      income: "pegar 1 moeda",
      aid: "pedir ajuda externa",
      coup: <>dar um golpe em {target}</>,
      tax: "cobrar imposto",
      steal: <>roubar de {target}</>,
      exchange: "trocar cartas",
      kill: <>assassinar {target}</>,
    };
    const action = findTurnAction(pending.action);
    const context = pending.block
      ? <>{playerLabel(pending.block.seat)} bloqueou com <RoleBadge role={pending.block.role} />.</>
      : action ? <>{actor} quer {intent[action.id]}.</> : <>{actor} declarou {pending.action}.</>;
    status = waiting ? <>{context} Aguardando respostas.</> : context;
  }

  const responseLabels: Record<string, string> = {
    pass: pending?.block ? "Eu aceito o bloqueio" : "Eu permito",
    challenge: "Eu duvido",
    block: "Eu bloqueio com",
    prove: "Eu mostro",
    card: "Eu perco",
  };
  const ownPlayer = ownSeat === undefined ? undefined : court.seats[ownSeat];
  const otherSeats = Array.from({ length: court.seats.length - Number(ownSeat !== undefined) }, (_, index) =>
    (index + (ownSeat === undefined ? 0 : ownSeat + 1)) % court.seats.length);
  const expanded = court.seats.length > 6;
  const positions = expanded ? expandedSeatPositions[otherSeats.length] : seatPositions[otherSeats.length];
  const lastRow = expanded && otherSeats.length >= 8 ? 4 : 3;
  const hand = ownSeat !== undefined && ownPlayer ? (
    <section aria-label="Sua mão" className="pointer-events-auto max-w-full max-sm:[--coup-card-width:clamp(3.5rem,17cqi,4.5rem)]">
      <CoupSeat state={state} participants={participants} seat={ownSeat} coins={ownPlayer.coins} stacked={court.ownHand.length > 1} playing={playing} play={visiblePlay}>
        {court.ownHand.map((role, index) => {
          const choice = answeringChallenge ? undefined : choices.find(option => option.key === `card:${index}`);
          if (choice) {
            const key = shortcut(choice.key);
            return (
              <Button key={index} variant="flat" aria-label={role} aria-keyshortcuts={key} title={key ? `${role} (${shortcutLabel(key)})` : role} data-coup-hidden disabled={busy} onClick={() => choose(choice)}
                className={cn(cardShape, "p-0 enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:ring-2 focus-visible:ring-secondary")}>
                <InfluenceArt role={role} />
              </Button>
            );
          }
          const playable = onTurn ? actions.find(entry => entry.role === role && entry.available) : undefined;
          if (!playable) return <span key={index} role="img" aria-label={role} data-coup-hidden className={cardShape}><InfluenceArt role={role} /></span>;
          const key = canConfigure ? shortcut(playable.id) : undefined;
          const label = `${role} · ${coupActionLabels[playable.id]}`;
          return (
            <Button key={index} variant="flat" aria-label={label} aria-keyshortcuts={key} title={key ? `${label} (${shortcutLabel(key)})` : label}
              data-coup-hidden disabled={busy} onClick={() => playable.run?.()}
              className={cn(cardShape, "p-0 enabled:cursor-pointer enabled:hover:ring-2 enabled:hover:ring-secondary focus-visible:ring-2 focus-visible:ring-secondary")}>
              <InfluenceArt role={role} />
            </Button>
          );
        })}
        <RevealedInfluences roles={ownPlayer.revealed} />
      </CoupSeat>
    </section>
  ) : undefined;

  const table = (
    <section ref={boardRef} aria-label="Mesa de influências" className="@container/coup relative min-w-0 [--coup-card-overlap:1.5]">
      <div className={cn("grid min-w-0 gap-4 [--coup-card-width:clamp(1.75rem,min(8.5vw,11dvh),3.25rem)] max-sm:[--coup-card-width:clamp(2.375rem,13.5cqi,3.25rem)] @[66rem]/coup:[--coup-card-width:clamp(3.25rem,min(5vw,11dvh),5.75rem)]",
        liveLayout && "pb-56 sm:pb-60 @[47rem]/coup:pb-0")}>
        <div className={cn(
          "grid min-w-0 items-start gap-4 [--coup-guide-width:clamp(15rem,25cqi,20rem)]",
          "@[47rem]/coup:transition-[grid-template-columns] duration-300 ease-in-out motion-reduce:transition-none",
          guideReduced ? "@[47rem]/coup:grid-cols-[4.125rem_minmax(0,1fr)]"
            : "@[47rem]/coup:grid-cols-[var(--coup-guide-width)_minmax(0,1fr)]",
        )}>
          <div ref={playAreaRef} data-coup-play-area className={cn(
            "@container/coup-board min-w-0 @[47rem]/coup:col-start-2 @[47rem]/coup:row-start-1",
            liveLayout && "min-h-[calc(100dvh-var(--header-height))] max-sm:min-h-0 @[47rem]/coup:min-h-0"
          )}>
            <div className={cn(
              "relative grid w-full min-h-72 grid-cols-12 items-center gap-y-6 px-1 py-14",
              lastRow === 4 ? "grid-rows-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]" : "grid-rows-[auto_minmax(0,1fr)_auto]",
              expanded && "sm:grid-cols-[repeat(24,minmax(0,1fr))]",
              liveLayout && "min-h-[max(19rem,calc(100dvh-22rem))] @[47rem]/coup:h-[max(25rem,calc(100dvh-12.5rem))]",
              liveLayout && expanded && [
                "@[47rem]/coup:pt-[clamp(0rem,calc(100dvh-42rem),3.5rem)] @[47rem]/coup:pb-0 @[47rem]/coup:gap-y-0",
                lastRow === 4 && "@[47rem]/coup:grid-rows-[repeat(4,minmax(0,1fr))]",
              ],
              "max-sm:gap-y-3 max-sm:pt-6 max-sm:pb-12",
              liveLayout
                ? "max-sm:min-h-[calc(100dvh-var(--header-height)-7.5rem)]"
                : "max-sm:min-h-[calc(3.5rem+85cqi)]"
            )}>
              <div
                data-coup-surface
                className={cn(
                  "pointer-events-none absolute bottom-0 grid place-items-center rounded-full bg-contrast/6",
                  expanded ? "inset-x-[10%]" : "inset-x-[15%]",
                  "top-[8%] my-auto max-h-[min(74cqi,18rem)] @[47rem]/coup:top-[22%] @[47rem]/coup:max-h-none",
                  "max-sm:top-14 max-sm:my-0 max-sm:max-h-none inset-shadow-table"
                )}
              >
                <div className="flex items-center justify-center gap-2 max-sm:[--coup-card-width:clamp(2rem,10cqi,2.75rem)] sm:gap-4">
                  <div className="grid shrink-0 justify-items-center gap-1 font-medium">
                    <span role="img" aria-label="Baralho" data-coup-deck className={cn(cardShape, "max-sm:justify-center max-sm:p-0")}>
                      <InfluenceArt />
                      <div className={cn("relative z-2 opacity-60 max-sm:hidden")}>Baralho</div>
                      <div className="relative z-2 -mb-4 text-8xl max-sm:mb-0 max-sm:text-lg max-sm:tabular-nums">{court.deckCount} </div>
                    </span>
                  </div>
                  <div className="grid shrink-0 justify-items-center gap-1 text-xs text-muted">
                    <div role="img" aria-label="Tesouro da corte" data-coup-treasury className="relative h-10 w-10 max-sm:h-8 max-sm:w-7 max-sm:[&>img]:w-4 sm:h-20 sm:w-16">
                      {treasuryCoins.map(([x, y]) => <CoinPiece key={`${x},${y}`} style={{ left: `${x}%`, top: `${y}%` }} />)}
                    </div>
                  </div>
                </div>
              </div>
              <ul aria-label="Assentos da mesa" role="list" className="contents">
                {otherSeats.map((seat, index) => {
                  const { coins, hiddenCount, revealed } = court.seats[seat];
                  const [row, column] = positions[index];
                  const insetTopSeat = !expanded && otherSeats.length === 5 && row === 1;
                  const desktopColumn = column === 5 ? 10
                    : row === 1 && (column === 2 || column === 8) ? (column < 5 ? 6 : 14)
                    : row === 1 || row === lastRow ? (column < 5 ? 5 : 15)
                    : (column < 5 ? 1 : 19);
                  const position = expanded ? {
                    gridRow: row,
                    "--coup-seat-column": column,
                    "--coup-desktop-column": desktopColumn,
                  } as CSSProperties : { gridRow: row, gridColumn: `${column} / span 4` };
                  return (
                    <li key={seat} style={position} className={cn(
                      "relative z-10 grid w-full min-w-0 justify-items-center",
                      expanded && "[grid-column:var(--coup-seat-column)/span_4] sm:[grid-column:var(--coup-desktop-column)/span_6] sm:[--coup-card-width:clamp(2.25rem,min(8cqi,calc((100dvh-28rem)/6)),4.75rem)]",
                      !expanded && row === 1 && "sm:translate-y-5 @[47rem]/coup:translate-y-0",
                      court.seats.length === 4 && row === 2 && "sm:-translate-y-3 @[47rem]/coup:-translate-y-8",
                      insetTopSeat && column === 1 && "translate-x-0.5 @[30rem]/coup:translate-x-3 @[47rem]/coup:translate-x-[15%]",
                      insetTopSeat && column === 9 && "-translate-x-0.5 @[30rem]/coup:-translate-x-3 @[47rem]/coup:-translate-x-[15%]",
                    )}>
                      <CoupSeat state={state} participants={participants} seat={seat} coins={coins} stacked={hiddenCount === 2 && !revealed.length} playing={playing} play={visiblePlay} targeting={targeting} compact={expanded}>
                        {Array.from({ length: hiddenCount }, (_, index) => <span key={index} role="img" aria-label="Oculta" data-coup-hidden className={cardShape}>
                          <InfluenceArt />
                        </span>)}
                        <RevealedInfluences roles={revealed} />
                      </CoupSeat>
                    </li>
                  );
                })}
              </ul>
              <div aria-hidden="true" className={cn("invisible relative col-start-5 col-end-9 row-start-2 flex items-center justify-center gap-2 max-sm:[--coup-card-width:clamp(2rem,10cqi,2.75rem)] sm:gap-4",
                expanded && "sm:col-start-10 sm:col-end-16", lastRow === 4 && "row-end-4")}>
                <span className={cardShape} />
                <span className="h-10 w-10 shrink-0 max-sm:h-8 max-sm:w-7 sm:h-20 sm:w-16" />
              </div>
            </div>
          </div>
          <div>
            <section id={guideId} aria-labelledby={`${guideId}-title`} data-lenis-prevent
              className={liveLayout && !guideReduced ? "@[47rem]/coup:max-h-[calc(100dvh-var(--header-height)-1.5rem)] @[47rem]/coup:overflow-y-auto" : undefined}>
              <div className="relative z-20 mb-4 flex w-max items-center gap-2">
                <Button variant="flat" size="icon-sm" className="hidden @[47rem]/coup:inline-flex"
                  aria-label={guideReduced ? "Expandir ações do turno" : "Reduzir ações do turno"}
                  aria-expanded={!guideReduced} aria-controls={`${guideId}-actions`}
                  onClick={() => setGuideReduced(!guideReduced)}>
                  {guideReduced ? <PanelLeftOpen className="size-4" aria-hidden="true" /> : <PanelLeftClose className="size-4" aria-hidden="true" />}
                </Button>
                <h2 id={`${guideId}-title`} className="text-sm text-muted">Ações do turno</h2>
              </div>
              <ul id={`${guideId}-actions`} className="grid grid-cols-1 gap-2">
                {actions.map(({ id, role, icon: Icon, description, targeted, selected, run }) => {
                  const key = canConfigure ? shortcut(id) : undefined;
                  const labelId = `${guideId}-${id}`;
                  return (
                    <li key={id} className="min-w-0">
                      <Button variant="ghost" disabled={!run} aria-keyshortcuts={run && !targeting ? key : undefined}
                        aria-labelledby={labelId} aria-describedby={`${labelId}-description`}
                        aria-pressed={targeted ? selected : undefined} onClick={run}
                        className={cn(
                          "grid w-full grid-cols-[3rem_minmax(0,1fr)] items-start justify-start gap-2 overflow-hidden rounded-xl p-2 text-left text-foreground disabled:opacity-100",
                          "@[47rem]/coup:grid-cols-[3rem_calc(var(--coup-guide-width)-4.5rem-2*var(--border-width-hairline))]",
                          "transition-[width,background-color,border-color] duration-300 ease-in-out motion-reduce:transition-none",
                          "enabled:cursor-pointer enabled:hover:border-contrast focus-visible:border-secondary",
                          selected ? "border-secondary bg-secondary/10" : "bg-contrast/6",
                          guideReduced && [
                            "@[47rem]/coup:relative @[47rem]/coup:z-20 @[47rem]/coup:disabled:pointer-events-auto",
                            "@[47rem]/coup:hover:w-(--coup-guide-width) @[47rem]/coup:focus-visible:w-(--coup-guide-width)",
                            selected ? "[--coup-action-bg:color-mix(in_oklab,var(--color-secondary)_12%,var(--color-surface))]"
                              : "[--coup-action-bg:var(--color-surface)]",
                          ])}>
                        <span className="grid h-full place-items-center">
                          <Icon className={cn("size-6", turnActionIconColors[id] ?? "text-muted", run ? "opacity-100" : "opacity-80")} aria-hidden="true" />
                        </span>
                        <span className="grid min-w-0 gap-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span id={labelId} className="text-sm font-semibold">{coupActionLabels[id]}</span>
                            {role && <RoleBadge role={role} />}
                            {key && <kbd aria-hidden="true" className="ml-auto text-xs font-sans text-muted">{shortcutLabel(key)}</kbd>}
                          </span>
                          <span id={`${labelId}-description`} className="text-xs font-normal text-muted">{description}</span>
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
        <GameActionBar contained={!liveLayout} anchor={playAreaRef} above={hand} inlineStatus={!replayControls} wide={Boolean(replayControls) || canConfigure}
          settings={canConfigure ? settings : undefined}
          status={targeting ? <TargetPicker key={`${state.step}:${action?.id}`} status={targetStatus} playerCount={state.players.length}
            targets={targeting.seats.map(seat => ({ seat, ...playerProfile(participants, seat, state.players[seat].name) }))}
            selected={targeting.selected} onPreview={selected => setTargetPrompt(prompt => prompt && { ...prompt, selected })}
            onConfirm={targeting.choose} cancelShortcut={shortcut("cancel")} /> : status}>
          {replayControls}
          {resultControl}
          {reactionClock}
          {targeting && <GameShortcutButton label="Cancelar" shortcut={shortcut("cancel")} variant="ghost" onClick={cancelTarget} />}
          {responses.length > 0 && <div role="group" aria-label="Respostas à jogada" className="flex shrink-0 items-center gap-1.5">
            {responses.map(choice => {
              const [kind, argument] = choice.key.split("@", 1)[0].split(":");
              const blockRole = kind === "block" ? argument : undefined;
              const challengeRole = kind === "challenge" && pending
                ? pending.block?.role ?? pending.role ?? findTurnAction(pending.action)?.role
                : undefined;
              const proving = kind === "prove";
              const yielding = kind === "card";
              const role = blockRole ?? challengeRole ?? (proving || yielding ? choice.label : undefined);
              return (
                <GameShortcutButton key={choice.key} variant={yielding ? "destructive" : kind === "pass" ? "default" : "secondary"}
                  label={responseLabels[kind] ?? choice.label}
                  aria-label={challengeRole ? `${challengePhrase(challengeRole)} ${challengeRole}!` : undefined}
                  shortcut={shortcut(responseShortcutId(choice))} disabled={busy} onClick={() => choose(choice)}>
                  {role && <RoleBadge role={role} />}
                </GameShortcutButton>
              );
            })}
          </div>}
          {playing && !targeting && (
            <Button size="sm" variant="secondary" asChild className="@[47rem]/coup:hidden">
              <a href={`#${guideId}`}>Ver ações</a>
            </Button>
          )}
        </GameActionBar>
      </div>
    </section>
  );

  return (
    <GameTableLayout aside={renderPlayers(targeting)} history={history}>
      <section aria-label={`Mesa de ${name}`} className="grid min-w-0 gap-4" data-testid="coup-table">
        {header}
        {table}
      </section>
    </GameTableLayout>
  );
}
