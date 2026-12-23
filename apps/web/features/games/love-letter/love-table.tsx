"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { TableHeader } from "../table-2d/components";
import type { TableMotionOptions } from "../table-2d/motion";
import { loveTokenGoal, type LoveAction, type LoveView, type MatchParticipant } from "@croebet/shared";
import { GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { playerProfile } from "../player-name";
import { useGameActionBar } from "../use-game-action-bar";
import { classic, modern } from "./love-card";
import { loveHistory } from "./history";
import { LoveCardRules } from "./card-rules";
import { LoveScene, LoveTokenCount } from "./love-scene";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import { TargetPicker } from "../player-target-picker";

type Props = {
  header?: TableHeader;
  version: number;
  motion?: TableMotionOptions;
  isReplay?: boolean;
  tableOnly?: boolean;
  replayControls?: ReactNode;
  resultControl?: ReactNode;
  notice?: ReactNode;
  state: LoveView;
  busy: boolean;
  play: (action: LoveAction) => Promise<void>;
  viewerSeat?: number;
  participants: MatchParticipant[];
  onAnimating?: (busy: boolean) => void;
};
type Play = Extract<LoveAction, { type: "play" }>;
const targetPrompts: Record<number, string> = {
  1: "Escolha um jogador para adivinhar a carta.",
  2: "Escolha um jogador para ver a carta.",
  3: "Escolha um jogador para comparar as cartas.",
  5: "Escolha um jogador para descartar a carta.",
  7: "Escolha um jogador para trocar de carta.",
};

export function LoveTable({ state, busy, play, viewerSeat, participants, onAnimating, header, notice,
  replayControls, resultControl, version, motion = {}, isReplay = false, tableOnly = false }: Props) {
  const [moving, setMoving] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [cardIndex, setCardIndex] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const decisionKey = `${motion.scope ?? ""}:${viewerSeat ?? "public"}:${version}`;
  const [decision, setDecision] = useState(decisionKey);
  if (decision !== decisionKey) {
    setDecision(decisionKey);
    cancelChoice();
  }
  const names = state.mode === "classic" ? classic : modern;
  const me = viewerSeat === undefined ? undefined : state.players[viewerSeat];
  const legal = viewerSeat === undefined || isReplay || tableOnly ? [] : state.legalActions;
  const plays = legal.filter((action): action is Play => action.type === "play");
  const returns = legal.filter(action => action.type === "return");
  const myTurn = state.phase === "playing" && viewerSeat === state.turn && legal.length > 0;
  const hand = me?.hand ?? [];
  const countess = 8;
  const forcedCountess = !state.pending && hand.includes(countess) && plays.length > 0 && plays.every(action => action.card === countess);
  const card = cardIndex === null ? null : hand[cardIndex] ?? null;
  const selected = plays.filter(action => action.card === card);
  const targets = [...new Set(selected.flatMap(action => action.target === undefined ? [] : [action.target]))];
  const choosing = card !== null;
  const blocked = busy || moving;
  const guesses = [...new Set(selected.filter(action => action.target === target).flatMap(action => action.guess === undefined ? [] : [action.guess]))];
  const inspection = state.inspection;
  const canContinue = legal.some(action => action.type === "continue");
  const inspecting = inspection?.cards.some(card => card.value !== null);
  const playerLabel = (seat: number) => <GameActionPlayer profile={playerProfile(participants, seat, state.players[seat].name)} />;
  const winners = state.winners.map((seat, index) => <Fragment key={seat}>{index > 0 && ", "}{playerLabel(seat)}</Fragment>);
  const comparison = inspection?.kind === "baron" && inspection.cards.every(card => card.value !== null)
    ? inspection.cards[0].value === inspection.cards[1].value ? "Empate"
      : <>{playerLabel(inspection.cards[0].value! < inspection.cards[1].value! ? inspection.actor : inspection.target)} tem a menor carta</>
    : "";
  const turnStatus = <>Vez de {playerLabel(state.turn)}</>;
  const status = inspection ? inspection.kind === "priest" ? "Revelação do Padre" : "Comparação do Barão"
    : state.phase === "over" ? <>Vitória: {winners}</>
    : state.phase === "summary" ? <>Rodada encerrada · {winners}</>
    : viewerSeat === state.turn ? "Escolha uma carta para jogar" : turnStatus;
  const instruction = inspection ? inspecting ? <>
      {inspection.kind === "priest" ? <>Carta de {playerLabel(inspection.target)}</> : comparison}
      {canContinue ? <> · <InspectionClock deadline={inspection.deadline} /></> : " · Aguarde a confirmação"}
    </> : <>{playerLabel(inspection.controller)} está olhando as cartas</>
    : returns.length ? hand.length === 3 ? "Devolva duas cartas ao baralho." : "Devolva mais uma carta ao baralho."
    : card === null ? "" : target === null && targets.length ? targetPrompts[card] : guesses.length ? "Qual carta você acha que ele tem?" : "";

  function cancelChoice() {
    setActionNotice("");
    setCardIndex(null);
    setTarget(null);
    setPreview(null);
  }

  function chooseCard(index: number) {
    if (blocked || !myTurn || inspection) return;
    const value = hand[index];
    if (forcedCountess && value !== countess) {
      setActionNotice("Você deve jogar a Condessa quando também tem o Rei ou o Príncipe na mão.");
      return;
    }
    setActionNotice("");
    setPreview(null);
    const actions = plays.filter(action => action.card === value);
    if (actions.length === 1 && actions[0].guess === undefined) { void play(actions[0]); return; }
    const cardTargets = [...new Set(actions.flatMap(action => action.target === undefined ? [] : [action.target]))];
    setCardIndex(cardIndex === index ? null : index);
    setTarget(cardIndex !== index && cardTargets.length === 1 ? cardTargets[0] : null);
  }
  function chooseTarget(seat: number) {
    if (blocked) return;
    const actions = selected.filter(action => action.target === seat);
    if (actions.length === 1 && actions[0].guess === undefined) { void play(actions[0]); return; }
    if (actions.length) setTarget(seat);
  }
  function returnCard(index: number) {
    const action = returns.find(action => action.slot === index);
    if (action && !blocked) void play(action);
  }
  const labels: Record<number, string> = {};
  hand.forEach((value, index) => {
    const canReturn = returns.some(action => action.slot === index);
    if (myTurn && (state.pending ? canReturn : forcedCountess || plays.some(a => a.card === value))) {
      labels[index] = state.pending ? `Devolver carta ${index + 1}: ${value} · ${names[value]}` : `${forcedCountess && value !== countess ? "Escolher" : "Jogar"} ${value} · ${names[value]}`;
    }
  });
  const submitGuess = (guess: number) => {
    const action = selected.find(action => action.target === target && action.guess === guess);
    if (action && !blocked) { cancelChoice(); void play(action); }
  };
  const next = !blocked && legal.some(action => action.type === "next") ? () => { void play({ type: "next" }); } : undefined;
  const continueInspection = () => { void play({ type: "continue" }); };
  const settings = useGameActionBar("love-letter", [
    { id: "continue", label: "Continuar", defaultKey: "Enter", run: canContinue && !blocked ? continueInspection : undefined },
    { id: "next", label: "Próxima rodada", run: next },
    { id: "cancel", label: "Cancelar escolha", defaultKey: "Escape", run: choosing ? cancelChoice : undefined },
    ...Array.from({ length: 10 }, (_, value) => {
      const index = hand.findIndex((card, index) => card === value && !!labels[index]);
      return { id: `card-${value}`, label: `Carta ${value}`, defaultKey: String(value),
        run: myTurn && !blocked && !inspection && (state.pending || !choosing) && index >= 0 ? () => state.pending ? returnCard(index) : chooseCard(index) : undefined };
    }),
  ]);
  const [continueShortcut, nextShortcut, cancelShortcut] = settings.shortcuts.map(shortcut => shortcut.key);
  const targeting = !blocked && targets.length ? { seats: targets, selected: target ?? preview, choose: chooseTarget } : undefined;
  const search = targeting && target === null && <TargetPicker key={cardIndex} status={instruction} playerCount={state.players.length}
    targets={targets.map(seat => ({ seat, ...playerProfile(participants, seat, state.players[seat].name) }))}
    selected={preview} onPreview={setPreview} onConfirm={chooseTarget} cancelShortcut={cancelShortcut} />;
  const actionBar = isReplay ? replayControls ? { wide: true, children: replayControls } : undefined
    : resultControl ? { inlineStatus: true, status, children: resultControl }
    : {
      settings, inlineActions: choosing,
      status: <div className="max-w-sm space-y-1">
        <div>{blocked && state.phase === "playing" && !inspection && !returns.length ? turnStatus : actionNotice || search || instruction || status}</div>
      </div>,
      children: <>
        {canContinue && <GameShortcutButton label="Continuar" shortcut={continueShortcut} disabled={blocked} onClick={continueInspection} />}
        {next && <GameShortcutButton label="Próxima rodada" shortcut={nextShortcut} onClick={next} />}
        {choosing && <GameShortcutButton label="Cancelar" shortcut={cancelShortcut} size="default" variant="secondary" className="[&_kbd]:inline" title={undefined} onClick={cancelChoice} />}
      </>,
    };

  const goal = loveTokenGoal(state.mode, state.players.length);
  const players = <GamePlayersPanel>
    {state.players.map((player, seat) => <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
      current={state.phase === "playing" && seat === state.turn} inactive={player.out} targeting={targeting}
      detail={player.out ? "Eliminado" : player.protected ? "Protegido" : undefined}
      summary={<LoveTokenCount tokens={player.tokens} goal={goal} />} />)}
  </GamePlayersPanel>;

  const history = useMemo(() => loveHistory(state, participants), [state, participants]);

  const table = <LoveScene header={header} actionBar={actionBar} version={version} motion={motion} isReplay={isReplay} tableOnly={tableOnly}
      disabled={blocked} view={state} viewer={viewerSeat} participants={participants} selected={cardIndex} labels={labels}
      onAnimating={value => { setMoving(value); onAnimating?.(value); }} targeting={targeting}
      onCard={state.pending ? returnCard : chooseCard} nextRound={next}
      guesses={guesses.map(value => ({ value, label: `Adivinhar ${value} · ${names[value]}` }))} onGuess={submitGuess} />;
  if (tableOnly) return table;
  return <><GameTableLayout history={history} aside={players}>{notice}{table}</GameTableLayout><LoveCardRules mode={state.mode} /></>;
}

function InspectionClock({ deadline }: { deadline?: number | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, []);
  const seconds = deadline != null && now !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 30;
  return <span role="timer" aria-label="Tempo de inspeção">{seconds ? `${seconds}s` : "Encerrando…"}</span>;
}
