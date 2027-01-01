"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, Hand, Star } from "lucide-react";
import {
  adedonhaAnswerLength, adedonhaViewSchema, isAdedonhaAnswer, startsWithLetter, type AdedonhaAction, type AdedonhaView,
} from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { CroinIcon } from "@/components/shared/croin-icon";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useOnlineUsers } from "@/features/profile/online-users-provider";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar, GameActionPlayer, GameShortcutButton } from "../game-action-bar";
import { GameControls } from "../game-controls";
import { tableViewerSeat, type GameTableProps } from "../game-module";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import { playerProfile } from "../player-name";
import { readShortcut, useGameActionBar } from "../use-game-action-bar";
import { useRemaining } from "../use-remaining";
import { WordCard } from "./word-card";

const format = new Intl.NumberFormat("pt-BR");
const list = new Intl.ListFormat("pt-BR");

function useRankingMotion(matchId: string, enabled: boolean, order: string) {
  const panel = useRef<HTMLDivElement>(null);
  const previous = useRef<{ order: string; positions: Map<HTMLElement, { x: number; y: number }> } | null>(null);
  const animations = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const cancel = () => {
      animations.current.forEach(animation => animation.cancel());
      animations.current = [];
    };
    motion.addEventListener("change", cancel);
    return () => {
      motion.removeEventListener("change", cancel);
      cancel();
      previous.current = null;
    };
  }, [matchId, enabled]);

  useLayoutEffect(() => {
    const before = previous.current;
    const rows = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-player-seat]") ?? []);
    const positions = new Map(rows.map(row => [row, { x: row.offsetLeft, y: row.offsetTop }]));
    previous.current = { order, positions };
    if (!before || before.order === order || !enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Include any unfinished movement so rapid ranking changes start at the visible position.
    const moves = rows.flatMap(row => {
      const from = before.positions.get(row);
      if (!from) return [];
      const to = positions.get(row)!;
      const transform = getComputedStyle(row).transform;
      const offset = new DOMMatrixReadOnly(transform === "none" ? undefined : transform);
      const x = from.x - to.x + offset.m41;
      const y = from.y - to.y + offset.m42;
      return x || y ? [{ row, x, y }] : [];
    });
    animations.current.forEach(animation => animation.cancel());
    animations.current = moves.map(({ row, x, y }) => row.animate(
      [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }],
      { duration: 300, easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
    ));
  });

  return panel;
}

/** One command travels at a time. The latest answers wait here instead of being dropped. */
function useCommandQueue(busy: boolean, play: GameTableProps["play"]) {
  const waiting = useRef<AdedonhaAction | null>(null);
  const flush = useEffectEvent(() => {
    if (busy || !waiting.current) return;
    const next = waiting.current;
    waiting.current = null;
    void play(next);
  });
  useEffect(() => { flush(); }, [busy]);
  return (action: AdedonhaAction) => {
    if (!busy) return void play(action);
    // A draft typed right after Stop must not take the place of the Stop that is waiting.
    if (waiting.current?.type === "adedonha-stop" && action.type === "adedonha-answers" && !action.done) return;
    waiting.current = action;
  };
}

function AnswerForm({ state, seat, send, formId, onReady }: {
  state: AdedonhaView; seat: number; send: (action: AdedonhaAction) => void; formId: string; onReady: (missing: number) => void;
}) {
  const id = useId();
  const [answers, setAnswers] = useState(() => state.categories.map((_, index) => state.answers?.[index] ?? ""));
  const sent = useRef(JSON.stringify(answers));
  const letter = state.letter!;
  const collecting = state.phase === "collect";
  const missing = answers.filter(answer => !isAdedonhaAnswer(answer, letter)).length;
  const delivered = state.players[seat].done;

  const report = useEffectEvent(() => onReady(missing));
  useEffect(() => { report(); }, [missing]);

  // Everyone hands in what was already written as soon as the round stops.
  const deliver = useEffectEvent(() => { if (!delivered) send({ type: "adedonha-answers", seat, round: state.round, answers, done: true }); });
  useEffect(() => { if (collecting) deliver(); }, [collecting]);

  function save() {
    const current = JSON.stringify(answers);
    if (collecting || current === sent.current) return;
    sent.current = current;
    send({ type: "adedonha-answers", seat, round: state.round, answers });
  }
  // A short pause also saves the field being typed, so reloading the page keeps it.
  const autosave = useEffectEvent(save);
  useEffect(() => {
    const pause = window.setTimeout(() => autosave(), 800);
    return () => window.clearTimeout(pause);
  }, [answers]);
  function focusNext(event: KeyboardEvent<HTMLInputElement>, index: number) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    if (missing === 0 && !event.repeat) return;
    event.preventDefault();
    if (event.repeat) return;
    const inputs = [...event.currentTarget.form!.querySelectorAll("input")];
    (inputs[index + 1] ?? inputs.find((_, item) => !isAdedonhaAnswer(answers[item], letter)))?.focus();
  }

  return <form id={formId} autoComplete="off" className="grid gap-y-8 gap-x-4 @xs:grid-cols-2 @2xl:grid-cols-3 p-8 bg-contrast/6 rounded-panel w-full max-w-6xl mx-auto" onSubmit={event => {
    event.preventDefault();
    if (missing || collecting) return;
    sent.current = JSON.stringify(answers);
    send({ type: "adedonha-stop", seat, round: state.round, answers });
  }}>
    {state.categories.map((category, index) => {
      const value = answers[index], wrong = value.trim() !== "" && !startsWithLetter(value, letter);
      const filled = isAdedonhaAnswer(value, letter);
      return <div key={category} className="grid min-w-0 content-start gap-1.5">
        <Field htmlFor={`${id}-${index}`} className="flex min-w-0 items-center gap-1.5 wrap-anywhere">{category}
          {filled && <Check className="size-4 shrink-0 text-tertiary motion-safe:animate-adedonha-pop" aria-label="Preenchida" role="img" />}
        </Field>
        <Input id={`${id}-${index}`} value={value} maxLength={adedonhaAnswerLength} autoFocus={index === 0} autoCapitalize="words" spellCheck={false}
          enterKeyHint={index + 1 < state.categories.length ? "next" : "done"} disabled={collecting}
          aria-invalid={wrong || undefined} aria-describedby={wrong ? `${id}-${index}-error` : undefined} onBlur={save} onKeyDown={event => focusNext(event, index)}
          onChange={event => setAnswers(current => current.map((answer, item) => item === index ? event.target.value : answer))} />
        <span id={`${id}-${index}-error`} aria-live="polite" className="empty:hidden text-xs text-destructive">{wrong && `Comece com ${letter}.`}</span>
      </div>;
    })}
  </form>;
}

const drawScale = 1.8;
const letterWheel = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const reducedMotion = "(prefers-reduced-motion: reduce)";

function Letter({ letter, drawing, live, remaining }: {
  letter: string; drawing: boolean; live: boolean; remaining: number;
}) {
  const tile = useRef<HTMLSpanElement>(null);
  const wasCentered = useRef(false);
  const [preview, setPreview] = useState<string | null>(null);
  const centered = drawing && live;
  const readRemaining = useEffectEvent(() => remaining);

  useEffect(() => {
    if (!centered) return;
    const preference = window.matchMedia(reducedMotion);
    const spinUntil = performance.now() + Math.min(1800, readRemaining() - 350);
    const letters = letterWheel.replace(letter, "");
    let delay = 60;
    let index = -1;
    let timer: number;
    function tick() {
      const left = spinUntil - performance.now();
      if (preference.matches || left <= 0) {
        setPreview(null);
        return;
      }
      index = (index + 1 + Math.floor(Math.random() * (letters.length - 1))) % letters.length;
      setPreview(letters[index]);
      timer = window.setTimeout(tick, Math.min(left, delay));
      delay *= 1.25;
    }
    function stopForReducedMotion() {
      if (!preference.matches) return;
      window.clearTimeout(timer);
      setPreview(null);
    }
    if (!preference.matches && spinUntil > performance.now()) timer = window.setTimeout(tick, 0);
    preference.addEventListener("change", stopForReducedMotion);
    return () => {
      window.clearTimeout(timer);
      preference.removeEventListener("change", stopForReducedMotion);
    };
  }, [centered, letter]);

  useLayoutEffect(() => {
    const returning = wasCentered.current && !centered && live;
    wasCentered.current = centered;
    const element = tile.current;
    if (!returning || !element || window.matchMedia(reducedMotion).matches) return;
    const { y, height } = element.getBoundingClientRect();
    const { clientHeight } = document.documentElement;
    const dy = (clientHeight - height) / 2 - y;
    const movement = element.animate([
      { transform: `translateY(${dy}px) scale(${drawScale})` },
      { transform: "none" },
    ], { duration: 440, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    return () => movement.cancel();
  }, [centered, live]);

  const shown = centered && preview ? preview : letter;
  return <span className="block size-22 shrink-0">
    <span ref={tile} role="img" aria-label={shown === letter ? `Letra ${letter}` : "Sorteando a letra"} className={cn(
      "pointer-events-none grid size-22 place-items-center rounded-panel bg-brand text-5xl leading-none font-black text-white",
      centered && "fixed top-1/2 z-20 -mt-11",
    )} style={centered ? { transform: `scale(${drawScale})` } : undefined}>
      {shown}
    </span>
  </span>;
}

function clockLabel(milliseconds: number) {
  const seconds = Math.ceil(milliseconds / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, "0")).join(":");
}

function Progress({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  return <div role="progressbar" aria-label={label} aria-valuenow={Math.min(value, max)} aria-valuemax={max}
    className={cn("h-1 overflow-hidden rounded-full bg-contrast/12", className)}>
    <div className="h-full rounded-full bg-current motion-safe:transition-[width]" style={{ width: `${Math.min(100, value / max * 100)}%` }} />
  </div>;
}

export function AdedonhaTable({ game, room, viewerId, busy, controls, exit, play, resultControl, replayControls, audio }: GameTableProps) {
  const state = adedonhaViewSchema.parse(room.state);
  const { participants } = room;
  const { items: onlineUsers, usernames } = useOnlineUsers();
  const formId = useId();
  const live = room.status === "playing" && !replayControls;
  const viewer = tableViewerSeat(room, viewerId);
  const seat = live && viewer !== undefined && state.players[viewer]?.kind === "human" ? viewer : undefined;
  const send = useCommandQueue(busy, play);
  const remaining = useRemaining(state.timer, live);
  const [formProgress, setFormProgress] = useState({ round: 0, missing: state.categories.length });
  const missing = formProgress.round === state.round ? formProgress.missing : state.categories.length;
  const voteKey = `${state.round}:${state.category}`;
  const [vote, setVote] = useState<{ key: string; rejected: number[] }>({ key: "", rejected: [] });
  const rejected = vote.key === voteKey ? vote.rejected : state.words.flatMap((word, index) => word.rejected ? [index] : []);
  const [confirmed, setConfirmed] = useState("");

  const profile = (index: number) => playerProfile(participants, index, state.players[index].name);
  const tableRef = useRef<HTMLElement>(null);
  const writing = state.phase === "answer" || state.phase === "collect";
  const rating = state.phase === "rate";
  const ended = state.phase === "over" || state.phase === "canceled";
  const drawing = state.phase === "draw";
  const collecting = state.phase === "collect";
  const timed = !ended && state.timer.deadline !== null && state.timer.duration > 0;
  const own = seat !== undefined ? state.players[seat] : undefined;
  const answering = state.phase === "answer" && !!own;
  const canStop = answering && missing === 0;
  const submitting = busy && confirmed === voteKey;
  const rate = (marks: number[], draft: boolean) => send({ type: "adedonha-rate", seat: seat!, round: state.round,
    category: state.category!, rejected: marks, ...(draft && { draft }) });
  const canContinue = !!own && !own.done;
  const summary = state.phase === "summary";
  function confirm() {
    setConfirmed(voteKey);
    rate(rejected, false);
  }
  function ready() {
    send({ type: "adedonha-ready", seat: seat!, round: state.round });
  }
  const advance = rating ? confirm : summary ? ready : undefined;
  const { shortcuts: [primaryShortcut] } = useGameActionBar("adedonha", [{
    id: "stop", label: rating ? "Confirmar avaliação" : summary ? "Estou pronto" : "Stop!", defaultKey: "Enter",
    run: canStop ? () => document.forms.namedItem(formId)?.requestSubmit()
      : canContinue && !busy ? advance : undefined,
  }]);
  function toggle(index: number) {
    const marks = rejected.includes(index) ? rejected.filter(item => item !== index) : [...rejected, index];
    setVote({ key: voteKey, rejected: marks });
    rate(marks, true);
  }
  const pending = state.players.flatMap((player, index) => player.kind === "human" && !player.done ? [index] : []);
  const category = state.category === null ? null : state.categories[state.category];
  const title = category ?? ({
    summary: "Placar da rodada", over: "Fim da partida", canceled: "Partida cancelada",
  } as Partial<Record<AdedonhaView["phase"], string>>)[state.phase];
  const finalScores = state.phase === "over";
  const scoreOf = (player: AdedonhaView["players"][number]) => finalScores ? player.score : player.roundScore ?? 0;
  const seats = state.players.map((player, index) => ({ player, index }));
  const standings = [...seats].sort((a, b) => scoreOf(b.player) - scoreOf(a.player));
  const ranking = seats.sort((a, b) => b.player.score - a.player.score);
  const rankingPanel = useRankingMotion(room.id, !replayControls, ranking.map(({ index }) => index).join(","));
  const ratingStatus = submitting ? "Confirmando…" : pending.length > 0
    ? <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
      <span>Aguardando</span>
      {pending.map(index => <GameActionPlayer key={index} profile={profile(index)} />)}
    </span>
    : own?.done && <span className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="size-4 motion-safe:animate-adedonha-pop" /> Avaliação concluída</span>;
  const status = rating ? ratingStatus : summary && pending.length > 0 && own?.done ? "Aguardando jogadores" : undefined;

  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>
    {room.potTotal > 0 && <Badge className="gap-1 tabular-nums"><CroinIcon />{format.format(room.potTotal)}<span className="sr-only"> Croins no pote</span></Badge>}
    {room.development && <Badge>Dev</Badge>}</>;
  const headerControls = <GameControls audio={audio} exit={exit} developmentControls={controls} />;

  const players = <div ref={rankingPanel}><GamePlayersPanel label="Classificação da partida" role="region"
    className="[&>ul]:relative @max-3xl/game-table:[&>ul]:grid @max-3xl/game-table:[&>ul]:grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] @max-3xl/game-table:[&>ul]:gap-1">
    {ranking.map(({ player, index }) => {
      const left = player.kind !== "human" && !player.bot;
      const participant = participants.find(person => person.seat === index);
      const offline = live && onlineUsers !== null && participant && !participant.localControllerId && !usernames.has(participant.username.toLowerCase());
      const completed = !left && (rating || collecting || state.phase === "summary") && player.done;
      const detail = left ? "Saiu da partida" : player.bot ? "Bot" : offline ? "Desconectado"
        : rating ? player.done ? "Confirmou" : "Avaliando"
        : collecting ? player.done ? "Entregou" : "Entregando"
        : state.phase === "summary" ? player.done ? "Pronto" : "Aguardando"
        : drawing || state.phase === "reveal" ? "Aguardando" : undefined;
      const rank = 1 + ranking.findIndex(item => item.player.score === player.score);
      return <GamePlayerRow key={index} seat={index} rank={rank} compact inactive={left || offline}
        profile={profile(index)} detail={detail}
        footer={writing && !left && <Progress className="mx-0.5 text-tertiary" value={player.filled} max={state.categories.length}
          label={`Categorias preenchidas por ${player.name}`} />}
        avatarBadge={completed && <span className="grid size-4 place-items-center rounded-full bg-tertiary text-tertiary-foreground motion-safe:animate-adedonha-pop">
          <Check className="size-3" aria-hidden="true" /></span>}
        summary={<span className="shrink-0 text-sm font-semibold tabular-nums" aria-label={`${player.score} pontos`}>{format.format(player.score)}</span>} />;
    })}
  </GamePlayersPanel></div>;

  const words = "flex flex-wrap justify-center gap-2.5 sm:gap-3 [&>li]:min-w-0 [&>li]:basis-full @xs:[&>li]:basis-[calc(50%-0.5rem)] @2xl:[&>li]:basis-[calc(100%/3-0.75rem)]";
  return <GameTableLayout containedActions={!live} aside={players} history={state.log.toReversed().map(message => ({ message }))}>
    <section ref={tableRef} className={cn("@container mx-auto flex w-full min-w-0 flex-col gap-4",
      live && "pb-[calc(var(--game-action-height,0px)+max(1rem,env(safe-area-inset-bottom)))]")}>
      <MatchHeader identity={identity} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div>
      </MatchHeader>

      <header className="grid gap-2">
        {timed && <Progress value={Math.min(state.timer.duration, remaining)} max={state.timer.duration} label="Tempo da etapa"
          className="text-brand" />}
        <div className="flex items-baseline justify-between gap-2 text-sm">
          <p className="text-muted">Rodada {state.round} de {state.rounds}</p>

          {state.category !== null && <div role="progressbar" aria-label="Avanço da avaliação" aria-valuenow={state.category + 1}
            aria-valuemax={state.categories.length} className="flex w-full max-w-lg gap-2">
            {state.categories.map((name, index) => <span key={name} className={cn("h-1 flex-1 rounded-full",
              index < state.category! ? "bg-contrast/50" : index === state.category ? "bg-contrast" : "bg-contrast/12")} />)}
          </div>}

          {timed && <span role="timer" aria-label="Tempo restante" className={cn("text-lg font-semibold tabular-nums", remaining <= 10_000 && "text-brand")}>{clockLabel(remaining)}</span>}
        </div>
      </header>

      <div className="flex items-center justify-center gap-4 py-4 text-center">
        {state.letter && !ended && state.phase !== "summary" && <Letter key={state.round} letter={state.letter}
          drawing={drawing} live={live} remaining={remaining} />}
        {title && <h2 className="text-xl font-semibold wrap-anywhere sm:text-2xl">{title}</h2>}
        {collecting && <div className="flex max-w-full items-center gap-2 rounded-panel bg-brand/10 px-3 py-2 font-semibold motion-safe:animate-adedonha-pop" role="status">
          <Hand className="size-5 shrink-0 text-brand" aria-hidden="true" />
          <span className="wrap-anywhere">{state.stopper !== null ? `${state.players[state.stopper].name} deu Stop!` : "O tempo acabou"}</span>
        </div>}
        {state.reveal && state.reveal.words.length === 0 && <p className="text-sm text-muted">Ninguém respondeu</p>}
        {state.reveal && state.reveal.words.length > 0 && state.reveal.blank.length > 0 && <p className="text-sm text-muted">
          Sem resposta: {list.format(state.reveal.blank.map(index => state.players[index].name))}
        </p>}
      </div>

      {writing && (seat !== undefined
        ? <AnswerForm key={state.round} state={state} seat={seat} send={send} formId={formId}
          onReady={missing => setFormProgress({ round: state.round, missing })} />
        : <p className="text-center text-sm text-muted">{list.format(state.categories)}</p>)}

      {rating && <div key={voteKey} className="grid gap-3 motion-safe:animate-adedonha-enter">
        <ul className={words} aria-label="Palavras" onKeyDown={event => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!event.repeat && !busy && canContinue && readShortcut(event.nativeEvent) === primaryShortcut.key) confirm();
        }}>{state.words.map((word, index) => <li key={index}>
          <WordCard text={word.text} own={word.own} rejected={rejected.includes(index)} locked={!!own?.done || submitting}
            onToggle={own ? () => toggle(index) : undefined} />
        </li>)}</ul>
      </div>}

      {state.reveal && <ul className={cn(words, "motion-safe:animate-adedonha-enter")} aria-label="Resultado da votação">
        {state.reveal.words.map((word, index) => <li key={index}>
          <WordCard word={word} profile={profile} />
        </li>)}
      </ul>}

      {(summary || finalScores) && <ol aria-label={finalScores ? "Placar final" : "Placar da rodada"}
        className={cn("divide-y divide-contrast/10 rounded-panel bg-surface", summary ? "mx-auto w-full max-w-2xl overflow-hidden" : "px-3")}>
        {standings.map(({ player, index }) => {
          const score = scoreOf(player);
          const rank = 1 + standings.filter(item => scoreOf(item.player) > score).length;
          const roundLeader = summary && rank === 1;
          return <li key={index} className={cn(roundLeader && "bg-quaternary/12")}>
            <div className={cn("flex min-w-0 items-center gap-4 py-4", summary && "px-3",
              !roundLeader && player.kind !== "human" && "opacity-50")}>
              <span className={cn("w-6 shrink-0 text-xs tabular-nums", roundLeader
                ? "rounded-full bg-quaternary py-1 text-center font-semibold text-white" : "text-muted")}>{rank}º</span>
              <ProfileAvatar profile={profile(index)} size="md" className="shrink-0" />
              <span className="min-w-0 flex-1 font-medium wrap-anywhere">{player.name}</span>
              <span className="shrink-0 text-right tabular-nums"><span className="block font-semibold">{!finalScores && "+"}{format.format(score)}</span>
                {!finalScores && <span className="text-xs text-muted">{format.format(player.score)} no total</span>}</span>
            </div>
          </li>;
        })}
      </ol>}

      {ended && state.history.map((round, index) => <Card key={index} className="overflow-x-auto" data-lenis-prevent>
        <h3 className="mb-3 font-semibold">Rodada {index + 1}, letra {round.letter}</h3>
        <table className="w-full min-w-lg text-left text-sm">
          <thead><tr className="text-muted"><th scope="col" className="py-2 pr-3 font-medium">Categoria</th>
            {state.players.map((player, item) => <th scope="col" key={item} className="px-2 py-2 font-medium wrap-anywhere">{player.name}</th>)}</tr></thead>
          <tbody>{round.categories.map(category => <tr key={category.name} className="border-t border-contrast/6 align-top">
            <th scope="row" className="py-2 pr-3 font-medium">{category.name}</th>
            {state.players.map((_, item) => {
              const word = category.words.find(entry => entry.authors.includes(item));
              return <td key={item} className="px-2 py-2 wrap-anywhere">{word ? <><span className={cn(!word.valid && "text-muted line-through")}>{word.text}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">{word.special && <Star className="size-3 fill-ranking-gold text-ranking-gold" aria-label="Palavra especial" />}{word.points} pontos</span></> : <span className="text-muted">Vazia</span>}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </Card>)}

      {replayControls ? <GameActionBar contained>{replayControls}</GameActionBar>
        : ended || room.status !== "playing" ? resultControl && <GameActionBar contained>{resultControl}</GameActionBar>
        : (answering || status || (rating || summary) && canContinue) && <GameActionBar anchor={tableRef} reserveSpace inlineStatus status={status}>
          {answering && <GameShortcutButton label="Stop!" shortcut={primaryShortcut.key} type="submit" form={formId} disabled={!canStop} />}
          {rating && canContinue && <GameShortcutButton label="Confirmar avaliação" shortcut={primaryShortcut.key}
            variant="tertiary" disabled={busy} onClick={confirm} />}
          {summary && canContinue && <GameShortcutButton label="Estou pronto" shortcut={primaryShortcut.key}
            variant="tertiary" disabled={busy} onClick={ready} />}
        </GameActionBar>}
    </section>
  </GameTableLayout>;
}
