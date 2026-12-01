"use client";

import { Fragment, useState, type ReactNode } from "react";
import type { TableViewportHeader } from "@/three/table/table-viewport";
import { X } from "lucide-react";
import type { LoveAction, LoveView, MatchParticipant } from "@croebet/shared";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { playerProfile } from "../player-name";
import { useGameActionBar } from "../use-game-action-bar";
import { Button } from "@/components/ui/button";
import { classic, modern, loveRoles } from "./love-card";
import { LoveScene } from "./love-scene";

type Props = { header?: TableViewportHeader; replayControls?: ReactNode; state: LoveView; busy: boolean; play: (action: LoveAction) => Promise<void>; viewerSeat?: number; participants: MatchParticipant[]; onAnimating?: (busy: boolean) => void };
type Play = Extract<LoveAction, { type: "play" }>;

export function LoveTable(props: Props) {
  return <LoveDecision {...props} />;
}

function LoveDecision({ state, busy, play, viewerSeat, participants, onAnimating, header, replayControls }: Props) {
  const [moving, setMoving] = useState(false);
  const [card, setCard] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const decisionKey = `${state.round}:${state.turn}:${state.pending}:${!!state.inspection}:${state.log.length}`;
  const [decision, setDecision] = useState(decisionKey);
  if (decision !== decisionKey) {
    setDecision(decisionKey); setCard(null); setTarget(null); setChosen([]);
  }
  const names = state.mode === "classic" ? classic : modern;
  const me = viewerSeat === undefined ? undefined : state.players[viewerSeat];
  const plays = state.legalActions.filter((action): action is Play => action.type === "play");
  const keeps = state.legalActions.filter(action => action.type === "keep");
  const myTurn = state.phase === "playing" && viewerSeat === state.turn && state.legalActions.length > 0;
  const hand = me?.hand ?? [];
  const selected = plays.filter(action => action.card === card);
  const targets = [...new Set(selected.flatMap(action => action.target === undefined ? [] : [action.target]))];
  const guesses = [...new Set(selected.filter(action => action.target === target).flatMap(action => action.guess === undefined ? [] : [action.guess]))];
  const inspection = state.inspection;
  const canContinue = state.legalActions.some(action => action.type === "continue");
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
      {canContinue ? " · Observe pelo tempo que quiser e clique em Continuar." : " · Aguarde a confirmação."}
    </> : <>{playerLabel(inspection.controller)} está observando as cartas.</>
    : state.pending && myTurn ? chosen.length ? "Toque nas cartas restantes na ordem de devolução ao fundo." : "Escolha a carta que deseja manter."
    : card === null ? "" : target === null && targets.length ? "Toque no jogador que receberá a carta." : guesses.length ? "Qual carta você acha que ele tem?" : "";

  function chooseCard(value: number) {
    if (busy) return;
    const actions = plays.filter(action => action.card === value);
    if (actions.length === 1 && actions[0].target === undefined) { void play(actions[0]); return; }
    const guardTargets = value === 1 ? [...new Set(actions.flatMap(action => action.target === undefined ? [] : [action.target]))] : [];
    setCard(card === value ? null : value);
    setTarget(card !== value && guardTargets.length === 1 ? guardTargets[0] : null);
  }
  function chooseTarget(seat: number) {
    if (busy) return;
    const actions = selected.filter(action => action.target === seat);
    if (actions.length === 1 && actions[0].guess === undefined) { void play(actions[0]); return; }
    setTarget(seat);
  }
  function chooseKeep(index: number) {
    if (busy || chosen.includes(index)) return;
    const order = [...chosen, index];
    const candidates = keeps.filter(action => order.every((handIndex, position) => action.cards[position] === hand[handIndex]));
    if (!candidates.length) return;
    if (order.length === hand.length || candidates.every(action => JSON.stringify(action) === JSON.stringify(candidates[0]))) { void play(candidates[0]); return; }
    setChosen(order);
  }
  const labels: Record<number, string> = {};
  hand.forEach((value, index) => {
    const canKeep = keeps.some(action => [...chosen, index].every((handIndex, position) => action.cards[position] === hand[handIndex])) && !chosen.includes(index);
    if (!busy && myTurn && (state.pending ? canKeep : plays.some(a => a.card === value))) {
      labels[index] = state.pending ? `${chosen.length ? "Devolver" : "Manter"} carta ${index + 1}: ${value} · ${names[value]}` : `Descartar ${value} · ${names[value]}`;
    }
  });
  const submitGuess = (guess: number) => {
    const action = selected.find(action => action.target === target && action.guess === guess);
    if (action && !busy) { setCard(null); setTarget(null); void play(action); }
  };
  const canAdvance = !busy && !moving && state.legalActions.some(action => action.type === "next");
  const draw = () => { if (canAdvance) void play({ type: "next" }); };
  const continueInspection = () => { void play({ type: "continue" }); };
  const actionBarSettings = useGameActionBar("love-letter", [
    { id: "continue", label: "Continuar", run: !replayControls && canContinue && !busy && !moving ? continueInspection : undefined },
    { id: "next", label: "Próxima rodada", run: !replayControls && canAdvance ? draw : undefined },
  ]);
  const [continueShortcut, nextShortcut] = actionBarSettings.shortcuts.map(shortcut => shortcut.key);
  const actionBar = replayControls ? <GameActionBar contained wide>{replayControls}</GameActionBar> : <GameActionBar contained
    settings={actionBarSettings} status={moving ? "Movendo cartas" : instruction || status}>
      {canContinue && <GameShortcutButton label="Continuar" shortcut={continueShortcut} disabled={busy || moving} onClick={continueInspection} />}
      {canAdvance && <GameShortcutButton label="Próxima rodada" shortcut={nextShortcut} onClick={draw} />}
      {(card !== null || chosen.length > 0) && <Button size="icon-sm" variant="secondary" aria-label="Cancelar escolha" onClick={() => { setCard(null); setTarget(null); setChosen([]); }}><X className="size-4" /></Button>}
      {chosen.length > 0 && <p className="text-xs text-muted">Manter: {names[hand[chosen[0]]]}{chosen.length > 1 && ` · Devolver: ${chosen.slice(1).map(index => names[hand[index]]).join(", ")}`}</p>}
      {card !== null && <p className="max-w-sm text-xs text-muted">{loveRoles[names[card]].effect}</p>}
      {state.removed.length > 0 && <details className="text-left text-xs text-muted"><summary className="cursor-pointer">Fora da rodada</summary>{state.removed.map(value => `${value} · ${names[value]}`).join(", ")}</details>}
    </GameActionBar>;
  return <section aria-label="Mesa do Love Letter" className="relative min-w-0">
    <LoveScene header={header} actions={actionBar} view={state} viewer={viewerSeat} participants={participants} selected={card} target={target} labels={labels} onAnimating={value => { setMoving(value); onAnimating?.(value); }}
      onCard={index => state.pending ? chooseKeep(index) : chooseCard(hand[index])} onSeat={chooseTarget} eligible={busy ? [] : targets}
      guesses={!busy && target !== null ? guesses.map(value => ({ value, label: `Adivinhar ${value} · ${names[value]}` })) : []} onGuess={submitGuess}
      canDraw={canAdvance}
      deckLabel={state.phase === "summary" && state.legalActions.some(a => a.type === "next") ? "Distribuir próxima rodada" : "Baralho"}
      onDraw={draw} />

  </section>;
}
