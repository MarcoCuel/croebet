"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Binoculars, Bot, Clock3, Eye, Fingerprint, Landmark, MapPin, MoonStar, Mountain, TrainFront, Wrench } from "lucide-react";
import { spyfallViewSchema, type SpyfallAction, type SpyfallLocation, type SpyfallView } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { GamePresentation, GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import { GameControls } from "../game-controls";
import { CancellationNotice } from "../match-cancellation";
import styles from "./spyfall.module.css";

const locationArt = {
  city: Landmark,
  nature: Mountain,
  stage: Eye,
  workshop: Wrench,
  journey: TrainFront,
  night: MoonStar,
} satisfies Record<SpyfallLocation["scene"], typeof Landmark>;

const results: Record<NonNullable<SpyfallView["recap"]>["reason"], string> = {
  uncaught: "Os espiões escaparam",
  "spy-accused": "Um espião foi descoberto",
  "civilian-accused": "Um civil foi condenado",
  "correct-guess": "O local foi descoberto",
  "wrong-guess": "Os espiões erraram o local",
};

function Countdown({ deadline }: { deadline: number }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const timer = window.setInterval(tick, 250);
    const firstTick = window.setTimeout(tick, 0);
    return () => { window.clearInterval(timer); window.clearTimeout(firstTick); };
  }, [deadline]);
  const value = seconds === null ? "—" : [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
  return <span role="timer" aria-label={"Tempo restante " + value} className="inline-flex items-center gap-1.5 font-mono text-lg tabular-nums">
    <Clock3 className="size-4" aria-hidden="true" />{value}
  </span>;
}

function SecretCard({ card, players, roleplay }: { card: NonNullable<SpyfallView["card"]>; players: SpyfallView["players"]; roleplay: boolean }) {
  const [open, setOpen] = useState(false);
  const Icon = open && card.kind === "civilian" ? locationArt[card.location.scene] : Fingerprint;
  return <Button variant="ghost" className={styles.secret} data-scene={open && card.kind === "civilian" ? card.location.scene : undefined} aria-expanded={open} onClick={() => setOpen(value => !value)}>
    <span className={styles.art} aria-hidden="true"><Icon strokeWidth={1.25} /></span>
    <span className="relative mt-auto flex flex-col items-start gap-1 text-left">
      <span className="text-xs font-medium text-white/75">{open ? "Sua carta · clique para ocultar" : "Sua carta"}</span>
      <strong className="text-xl leading-tight">{!open ? "Revelar carta" : card.kind === "spy" ? "Você é espião" : card.location.name}</strong>
      {open && card.kind === "civilian" && <span className="text-sm text-white/85">{card.role}{roleplay && " · interprete este papel"}</span>}
      {open && card.kind === "spy" && card.partner !== null && <span className="text-sm text-white/85">Seu parceiro · {players[card.partner].name}</span>}
    </span>
  </Button>;
}

export function SpyfallStatus({ state, seat }: { state: SpyfallView; seat?: number }) {
  const name = (index: number) => state.players[index].name;
  let status: string;
  switch (state.phase) {
    case "playing":
      status = state.question ? (seat === state.turn ? "Sua vez de responder" : name(state.turn) + " está respondendo")
        : seat === state.turn ? "Sua vez de perguntar" : "Pergunta de " + name(state.turn);
      break;
    case "discussion": status = "Discussão antes da votação final"; break;
    case "nomination": status = seat === state.nomination ? "Indique um suspeito ou passe" : "Acusação final de " + name(state.nomination!); break;
    case "vote": status = "Votação sobre " + name(state.vote!.suspect); break;
    case "guess": status = state.guesser === null ? "Palpite em andamento" : seat === state.guesser ? "Escolha o local da rodada" : "Palpite de " + name(state.guesser); break;
    default: status = state.recap ? results[state.recap.reason] : "Rodada encerrada";
  }
  return <h2 className="text-lg font-semibold leading-snug" aria-live="polite">{status}</h2>;
}

function Actions({ state, seat, busy, play }: { state: SpyfallView; seat: number; busy: boolean; play: GameTableProps["play"] }) {
  const has = (type: SpyfallAction["type"]) => state.legalActions.includes(type);
  const compose = has("spyfall-ask") ? "spyfall-ask" : has("spyfall-answer") ? "spyfall-answer" : has("spyfall-discuss") ? "spyfall-discuss" : null;
  const send = (action: SpyfallAction) => { void play(action); };
  const submitText = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!compose) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = String(data.get("text")).trim();
    if (!text) return;
    const action: SpyfallAction = compose === "spyfall-ask" ? { type: compose, seat, text, target: Number(data.get("target")) } : { type: compose, seat, text };
    void play(action).then(() => form.reset());
  };
  const submitVote = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send({ type: "spyfall-accuse", seat, target: Number(new FormData(event.currentTarget).get("suspect")) });
  };
  const submitGuess = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send({ type: "spyfall-guess", seat, locationId: String(new FormData(event.currentTarget).get("location")) });
  };
  const [confirmReveal, setConfirmReveal] = useState(false);
  return <fieldset disabled={busy} className="grid min-w-0 gap-3">
    {compose && <form onSubmit={submitText} className="flex min-w-0 flex-wrap items-center gap-2">
      {compose === "spyfall-ask" && <Select required aria-label="Para quem perguntar" name="target" defaultValue="" className="min-w-40">
        <option value="" disabled>Escolha um jogador</option>
        {state.askTargets.map(target => <option key={target} value={target}>{state.players[target].name}</option>)}
      </Select>}
      <Input required name="text" maxLength={240} className="min-w-40 flex-1" aria-label={compose === "spyfall-ask" ? "Sua pergunta" : compose === "spyfall-answer" ? "Sua resposta" : "Sua suspeita"} placeholder={compose === "spyfall-ask" ? "Escreva uma pergunta" : compose === "spyfall-answer" ? "Escreva sua resposta" : "Compartilhe sua suspeita"} />
      <Button type="submit">Enviar</Button>
    </form>}
    {has("spyfall-accuse") && <form onSubmit={submitVote} className="flex min-w-0 flex-wrap items-center gap-2">
      <Select required name="suspect" aria-label="Suspeito" defaultValue="" className="min-w-40">
        <option value="" disabled>Escolha um suspeito</option>
        {state.accuseTargets.map(target => <option key={target} value={target}>{state.players[target].name}</option>)}
      </Select>
      <Button type="submit" variant="secondary">Acusar</Button>
      {has("spyfall-pass") && <Button variant="ghost" onClick={() => send({ type: "spyfall-pass", seat })}>Passar</Button>}
    </form>}
    {has("spyfall-vote") && <div className="flex flex-wrap gap-2">
      <Button onClick={() => send({ type: "spyfall-vote", seat, approve: true })}>Condenar</Button>
      <Button variant="secondary" onClick={() => send({ type: "spyfall-vote", seat, approve: false })}>Discordar</Button>
    </div>}
    {has("spyfall-reveal") && <div className="flex flex-wrap gap-2">
      {confirmReveal ? <>
        <Button onClick={() => send({ type: "spyfall-reveal", seat })}>Revelar identidade e palpitar</Button>
        <Button variant="ghost" onClick={() => setConfirmReveal(false)}>Cancelar</Button>
      </> : <Button variant="secondary" onClick={() => setConfirmReveal(true)}><MapPin className="size-4" aria-hidden="true" />Adivinhar o local</Button>}
    </div>}
    {has("spyfall-guess") && <form onSubmit={submitGuess} className="flex flex-wrap gap-2">
      <Select required name="location" aria-label="Palpite de local" defaultValue="" className="min-w-40">
        <option value="" disabled>Escolha um local</option>
        {state.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}
      </Select>
      <Button type="submit">Confirmar palpite</Button>
    </form>}
  </fieldset>;
}

function Table({ game, room, viewerId, controls, exit, busy, play, replayControls, audio }: GameTableProps) {
  const state = spyfallViewSchema.parse(room.state);
  const seat = state.card ? room.participants.find(person => person.userId === viewerId)?.seat : undefined;
  const history = [...state.log].reverse().map(({ seat, text }) => ({
    message: seat === null ? text : state.players[seat].name + " · " + text,
    player: seat === null ? undefined : { name: state.players[seat].name, avatarUrl: room.participants.find(person => person.seat === seat)?.avatarUrl },
  }));
  const title = <><span data-game-title className="text-sm font-medium">{game.name}</span><Badge>Desenvolvimento</Badge></>;
  const buttons = <GameControls audio={audio} developmentControls={controls} exit={exit} />;
  const running = room.status === "playing" && !replayControls;
  const recap = state.recap;
  const reveal = recap?.reveal;
  const latestLine = (state.phase === "playing" || state.phase === "discussion") && state.log.at(-1);
  return <GameTableLayout history={history}>
    <MatchHeader identity={title} controls={buttons}>
      <div className="mb-3 flex flex-wrap items-center gap-2">{title}{buttons}</div>
    </MatchHeader>
    <CancellationNotice match={room} />
    <section aria-label="Mesa do Spyfall" className="grid min-w-0 gap-3">
      <Card className="grid gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted">Rodada {state.round}/{state.rounds} · {state.spyCount === 1 ? "1 espião" : "2 espiões"}</p>
            <SpyfallStatus state={state} seat={seat} />
          </div>
          {running && !room.onlyBots && state.deadline !== null && <Countdown key={state.deadline} deadline={state.deadline} />}
        </div>
        {state.question ? <p className="break-words rounded-lg bg-contrast/6 p-3 text-sm">{state.question.text}</p>
          : latestLine && latestLine.seat !== null && <p className="break-words rounded-lg bg-contrast/6 p-3 text-sm"><strong>{state.players[latestLine.seat].name}</strong> · {latestLine.text}</p>}
        {state.vote && <p className="text-sm text-muted">{state.vote.cast}/{state.players.length - 1} votos recebidos · {state.vote.required} votos favoráveis necessários</p>}
        {state.previousGuess && <p className="text-sm text-muted">Primeiro palpite · {state.previousGuess.name}</p>}
        {recap && reveal && <div className="space-y-1 text-sm">
          <p>Local da rodada · <strong>{reveal.location.name}</strong></p>
          <p>{reveal.spies.length === 1 ? "Espião" : "Espiões"} · {reveal.spies.map(index => state.players[index].name).join(", ")}</p>
          {reveal.guesses.map(guess => <p key={guess.seat}>{state.players[guess.seat].name} · {guess.location?.name ?? "Sem palpite"}</p>)}
        </div>}
        {running && seat !== undefined && state.legalActions.length > 0 && <Actions
          key={[state.round, state.phase, state.turn, state.question?.from, state.nomination, state.vote?.suspect, state.guesser].join("-")}
          state={state} seat={seat} busy={busy} play={play}
        />}
        {replayControls && <div className="min-w-0">{replayControls}</div>}
      </Card>

      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(9rem,12rem)_minmax(0,1fr)]">
        {state.card ? <SecretCard key={state.round} card={state.card} players={state.players} roleplay={state.roleplay} /> : <div className={styles.secret}>
          <span className={styles.art} aria-hidden="true"><Binoculars strokeWidth={1.25} /></span>
          <span className="relative mt-auto text-sm font-semibold">Espectador</span>
        </div>}
        <Card className="grid min-w-0 content-start gap-3 p-4 sm:p-5">
          <h3 className="text-sm font-semibold">Placar</h3>
          <ul className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
            {state.players.map((player, index) => <li key={index} className="flex min-w-0 items-center gap-2 border-b border-contrast/6 py-2">
              <Avatar className="size-7" aria-hidden="true">
                <AvatarImage src={room.participants.find(person => person.seat === index)?.avatarUrl ?? undefined} />
                <AvatarFallback>{player.kind === "normal" ? <Bot className="size-4" /> : Array.from(player.name)[0]?.toLocaleUpperCase("pt-BR")}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 text-sm"><p className="truncate" title={player.name}>{player.name}</p>{reveal && <p className="truncate text-xs text-muted">{reveal.roles[index] ?? "Espião"}</p>}</div>
              <span className="shrink-0 text-sm font-medium tabular-nums">{player.points} pts</span>
              {!!recap?.points[index] && <span className="shrink-0 text-xs text-muted">+{recap.points[index]}</span>}
            </li>)}
          </ul>
        </Card>
      </div>

      <Card className="space-y-3 p-4 sm:p-5">
        <h3 className="text-sm font-semibold">Locais possíveis</h3>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3 xl:grid-cols-4">
          {state.locations.map(location => {
            const Icon = locationArt[location.scene];
            return <li key={location.id} className="flex min-w-0 items-center gap-2 text-muted"><Icon className="size-4 shrink-0" aria-hidden="true" /><span>{location.name}</span></li>;
          })}
        </ul>
      </Card>
    </section>
  </GameTableLayout>;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table,
  result: room => {
    const state = spyfallViewSchema.parse(room.state);
    return {
      round: state.round, scoreLabel: "pts",
      players: state.players.map((player, seat) => ({ seat, name: player.name, score: player.points, winner: state.winners.includes(seat) })),
    };
  },
};
