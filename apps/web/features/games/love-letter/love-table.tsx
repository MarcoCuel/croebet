"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { TableHeader } from "../table-2d/components";
import type { TableMotionOptions } from "../table-2d/motion";
import { X } from "lucide-react";
import { loveTokenGoal, type LoveAction, type LoveView, type MatchParticipant } from "@croebet/shared";
import { GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { playerProfile } from "../player-name";
import { useGameActionBar } from "../use-game-action-bar";
import { classic, modern, LoveCard, loveRoles } from "./love-card";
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

export function LoveTable({ state, busy, play, viewerSeat, participants, onAnimating, header, notice,
  replayControls, resultControl, version, motion = {}, isReplay = false, tableOnly = false }: Props) {
  const [moving, setMoving] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [cardIndex, setCardIndex] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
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
  const keeps = legal.filter(action => action.type === "keep");
  const myTurn = state.phase === "playing" && viewerSeat === state.turn && legal.length > 0;
  const hand = me?.hand ?? [];
  const countess = state.mode === "classic" ? 7 : 8;
  const forcedCountess = !state.pending && hand.includes(countess) && plays.length > 0 && plays.every(action => action.card === countess);
  const card = cardIndex === null ? null : hand[cardIndex] ?? null;
  const selected = plays.filter(action => action.card === card);
  const targets = [...new Set(selected.flatMap(action => action.target === undefined ? [] : [action.target]))];
  const choosing = card !== null || chosen.length > 0;
  const blocked = busy || moving;
  const guesses = [...new Set(selected.filter(action => action.target === target).flatMap(action => action.guess === undefined ? [] : [action.guess]))];
  const inspection = state.inspection;
  const canContinue = legal.some(action => action.type === "continue");
  const inspecting = inspection?.cards.some(card => card.value !== null);
  const playerLabel = (seat: number) => <GameActionPlayer profile={playerProfile(participants, seat, state.players[seat].name)} />;
  const winners = state.winners.map((seat, index) => <Fragment key={seat}>{index > 0 && ", "}{playerLabel(seat)}</Fragment>);
  const comparison = inspection?.kind === "baron" && inspection.cards.every(card => card.value !== null)
    ? inspection.cards[0].value === inspection.cards[1].value ? "Empate: ninguém será eliminado."
      : <>{playerLabel(inspection.cards[0].value! < inspection.cards[1].value! ? inspection.actor : inspection.target)} tem a menor carta.</>
    : "";
  const status = inspection ? inspection.kind === "priest" ? "Revelação do Padre" : "Comparação do Barão"
    : state.phase === "over" ? <>Vitória: {winners}</>
    : state.phase === "summary" ? <>Rodada encerrada · {winners}</>
    : viewerSeat === state.turn ? "Escolha uma carta para descartar" : <>Vez de {playerLabel(state.turn)}</>;
  const instruction = busy ? "Aguarde a jogada…"
    : inspection ? inspecting ? <>
      {inspection.cards.map(({ seat }, index) => <Fragment key={seat}>{index > 0 && " · "}{playerLabel(seat)}</Fragment>)}
      {comparison && <> · {comparison}</>}
      {canContinue ? <> · <InspectionClock deadline={inspection.deadline} /> · Clique em Continuar para antecipar.</> : " · Aguarde a confirmação."}
    </> : <>{playerLabel(inspection.controller)} está observando as cartas.</>
    : state.pending && myTurn ? chosen.length ? "Toque nas cartas restantes na ordem de devolução ao fundo." : "Escolha a carta que deseja manter."
    : card === null ? "" : target === null && targets.length ? "Toque no jogador que receberá a carta." : guesses.length ? "Qual carta você acha que ele tem?" : "";

  function cancelChoice() {
    setActionNotice("");
    setCardIndex(null);
    setTarget(null);
    setPreview(null);
    setChosen([]);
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
    if (actions.length === 1 && actions[0].target === undefined) { void play(actions[0]); return; }
    const guardTargets = value === 1 ? [...new Set(actions.flatMap(action => action.target === undefined ? [] : [action.target]))] : [];
    setCardIndex(cardIndex === index ? null : index);
    setTarget(cardIndex !== index && guardTargets.length === 1 ? guardTargets[0] : null);
  }
  function chooseTarget(seat: number) {
    if (blocked) return;
    const actions = selected.filter(action => action.target === seat);
    if (actions.length === 1 && actions[0].guess === undefined) { void play(actions[0]); return; }
    if (actions.length) setTarget(seat);
  }
  function chooseKeep(index: number) {
    if (blocked || chosen.includes(index)) return;
    const order = [...chosen, index];
    const candidates = keeps.filter(action => order.every((handIndex, position) => action.cards[position] === hand[handIndex]));
    if (!candidates.length) return;
    if (order.length === hand.length || candidates.every(action => action.cards.every((value, position) => value === candidates[0].cards[position]))) { void play(candidates[0]); return; }
    setChosen(order);
  }
  const labels: Record<number, string> = {};
  hand.forEach((value, index) => {
    const canKeep = keeps.some(action => [...chosen, index].every((handIndex, position) => action.cards[position] === hand[handIndex])) && !chosen.includes(index);
    if (myTurn && (state.pending ? canKeep : forcedCountess || plays.some(a => a.card === value))) {
      labels[index] = state.pending ? `${chosen.length ? "Devolver" : "Manter"} carta ${index + 1}: ${value} · ${names[value]}` : `${forcedCountess && value !== countess ? "Escolher" : "Descartar"} ${value} · ${names[value]}`;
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
        run: myTurn && !blocked && !inspection && (state.pending || !choosing) && index >= 0 ? () => state.pending ? chooseKeep(index) : chooseCard(index) : undefined };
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
      settings, status: moving ? "Movendo cartas" : actionNotice || search || instruction || status,
      children: <>
        {canContinue && <GameShortcutButton label="Continuar" shortcut={continueShortcut} disabled={blocked} onClick={continueInspection} />}
        {next && <GameShortcutButton label="Próxima rodada" shortcut={nextShortcut} onClick={next} />}
        {choosing && <GameShortcutButton label="Cancelar escolha" shortcut={cancelShortcut} variant="secondary" onClick={cancelChoice}>
          <X className="size-4" aria-hidden="true" />
        </GameShortcutButton>}
        {chosen.length > 0 && <p className="text-xs text-muted">Manter: {names[hand[chosen[0]]]}{chosen.length > 1 && ` · Devolver: ${chosen.slice(1).map(index => names[hand[index]]).join(", ")}`}</p>}
        {card !== null && <p className="max-w-sm text-xs text-muted">{loveRoles[names[card]].effect}</p>}
      </>,
    };

  const goal = loveTokenGoal(state.mode, state.players.length);
  const players = <GamePlayersPanel>
    {state.players.map((player, seat) => <GamePlayerRow key={seat} seat={seat} profile={playerProfile(participants, seat, player.name)}
      current={state.phase === "playing" && seat === state.turn} inactive={player.out} targeting={targeting}
      detail={player.out ? "Eliminado" : player.protected ? "Protegido" : undefined}
      summary={<LoveTokenCount tokens={player.tokens} goal={goal} />} />)}
  </GamePlayersPanel>;

  const history = useMemo(() => [...state.log].reverse().map(message => {
    const seat = state.players.findIndex(player => message.startsWith(`${player.name} jogou `) || message === `${player.name} saiu da rodada.`);
    const player = state.players[seat];
    const played = player && message.slice(player.name.length).match(/^ jogou (\d+)(?: em | \(|\.)/);
    return {
      message,
      player: player ? playerProfile(participants, seat, player.name) : undefined,
      card: played ? <LoveCard value={Number(played[1])} mode={state.mode} small compact /> : undefined,
    };
  }), [participants, state.log, state.mode, state.players]);

  const table = <LoveScene header={header} actionBar={actionBar} version={version} motion={motion} isReplay={isReplay} tableOnly={tableOnly}
      chosen={chosen} disabled={blocked} view={state} viewer={viewerSeat} participants={participants} selected={cardIndex} labels={labels}
      onAnimating={value => { setMoving(value); onAnimating?.(value); }} targeting={targeting}
      onCard={state.pending ? chooseKeep : chooseCard} nextRound={next}
      guesses={guesses.map(value => ({ value, label: `Adivinhar ${value} · ${names[value]}` }))} onGuess={submitGuess} />;
  if (tableOnly) return table;
  return <GameTableLayout history={history} aside={players}>{notice}{table}</GameTableLayout>;
}

function InspectionClock({ deadline }: { deadline?: number | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, []);
  const seconds = deadline != null && now !== null ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 30;
  return <span role="timer" aria-label="Tempo de inspeção">{seconds ? `Encerra em ${seconds}s` : "Encerrando…"}</span>;
}
