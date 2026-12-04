"use client";

import { useEffect, useRef, useState } from "react";
import { Infinity as InfinityIcon, LogOut } from "lucide-react";
import { codenamesClueSchema, type CodenamesAction, type CodenamesEvent, type CodenamesTeam, type CodenamesView, type MatchParticipant } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Badge } from "@/components/ui/badge";
import { GamePlayersPanel } from "../game-players-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import { GameControls } from "../game-controls";
import type { GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import { playerProfile } from "../player-name";
import { identityLabels, teamLabels } from "./labels";
import { useLeaving } from "./use-leaving";
import { WordCard } from "./word-card";

const teamPanelColors = {
  secondary: "bg-secondary",
  brand: "bg-brand",
};

function historyMessage(event: CodenamesEvent, view: CodenamesView) {
  const name = "seat" in event ? view.players[event.seat]?.name ?? "Participante" : "";
  switch (event.kind) {
    case "start": return `${teamLabels[event.team]} começa a rodada.`;
    case "join": return `${name} entrou na sala.`;
    case "leave": return `${name} saiu da sala.`;
    case "team": return event.team ? `${name} entrou na ${teamLabels[event.team]}.` : `${name} passou a assistir.`;
    case "master": return event.claim ? `${name} assumiu uma vaga de mestre.` : `${name} liberou uma vaga de mestre.`;
    case "clue": return `${name} deu a pista “${event.clue.word}” · ${event.clue.quantity === "unlimited" ? "∞" : event.clue.quantity}.`;
    case "reveal": return `${name} revelou “${event.word}” · ${event.identity === event.team ? "acerto" : identityLabels[event.identity]}.`;
    case "turn": return `Vez da ${teamLabels[event.team]}.`;
    case "win": return `${teamLabels[event.team]} venceu.`;
  }
}

type Action = CodenamesAction extends infer T ? T extends CodenamesAction ? Omit<T, "game"> : never : never;
export function CodenamesTeamPanel({ team, view, members, waitingTeams, waitingMasters, waitingSlots = 1, viewerId, chooseTeam, chooseMaster, play, busy }: {
  team: CodenamesTeam; view?: CodenamesView; members: MatchParticipant[];
  waitingTeams?: Record<string, CodenamesTeam | null>;
  waitingMasters?: string[];
  waitingSlots?: number;
  viewerId?: string;
  chooseTeam?: (team: CodenamesTeam | null) => void;
  chooseMaster?: (claim: boolean) => void;
  play?: (action: Action) => void;
  busy: boolean;
}) {
  const roster = view
    ? view.players.flatMap((person, seat) => person.present && person.team === team ? [{ ...person, seat }] : [])
    : members.flatMap(person => waitingTeams?.[person.userId] === team
      ? [{ name: person.displayName || person.username, master: waitingMasters?.includes(person.userId) ?? false, seat: person.seat }] : []);
  const me = view?.viewer ? view.players[view.viewer.seat] : undefined;
  const viewerTeam = view ? me?.team : viewerId ? waitingTeams?.[viewerId] : null;
  const own = viewerTeam === team;
  const locked = view?.viewer?.exposed ?? false;
  const selectTeam = locked ? undefined : chooseTeam ?? (play ? (next: CodenamesTeam | null) => play({ type: "word-team", team: next }) : undefined);
  const selectMaster = locked ? undefined : chooseMaster ?? (play ? () => play({ type: "word-master", claim: true }) : undefined);
  const isMaster = view ? me?.master : !!viewerId && waitingMasters?.includes(viewerId);
  const slots = view?.masterSlots ?? waitingSlots;
  const agents = roster.filter(person => !person.master);
  const masters = roster.filter(person => person.master);
  const renderMembers = (players: typeof roster) => players.length > 0 && (
    <ul className="flex flex-wrap justify-center gap-x-2 gap-y-2.5">
      {players.map(person => {
        const profile = playerProfile(members, person.seat, person.name);
        return <li key={person.seat} className="w-16 max-w-full">
          <ProfileLink profile={profile} className="grid justify-items-center gap-0.5 rounded-lg focus-visible:outline-2"
            aria-label={profile.name} title={profile.name}>
            <ProfileAvatar profile={profile} className="size-10" />
            <span className="block w-full truncate text-center text-xs font-semibold">{profile.name}</span>
          </ProfileLink>
        </li>;
      })}
    </ul>
  );
  const actionClass = "w-full bg-white text-black";
  return <GamePlayersPanel label={teamLabels[team]} className={cn(teamPanelColors[team], "max-h-none [&>ul]:space-y-0")} header={
    <div className="flex items-center justify-between gap-2 px-2 py-1.5 min-h-11">
      <h2 className="text-sm font-semibold">{teamLabels[team]}</h2>
      <div className="flex items-center gap-1.5">
        {own && selectTeam && <Button variant="flat" size="icon-sm" className="text-inherit hover:bg-black/10 hover:text-inherit"
          aria-label="Sair da equipe e assistir" title="Sair da equipe e assistir" disabled={busy}
          onClick={() => selectTeam(null)}>
          <LogOut className="size-3.5" aria-hidden="true" />
        </Button>}
      </div>
    </div>
  }>
    <li>
      <section aria-label="Agentes" className="grid min-h-36 content-start gap-2 px-2 py-2.5">
        <h3 className="text-xs font-semibold">Agentes</h3>
        <div className="h-20 overflow-y-auto overscroll-contain">{renderMembers(agents) || <p className="text-xs opacity-80">Aguardando agentes</p>}</div>
        <div className="min-h-8">{selectTeam && !own && <Button size="sm" className={actionClass} disabled={busy}
          aria-label={viewerTeam ? `Trocar de equipe para ${teamLabels[team]}` : `Entrar na ${teamLabels[team]}`} onClick={() => selectTeam(team)}>
          {viewerTeam ? "Trocar de equipe" : "Entrar"}
        </Button>}</div>
      </section>
    </li>
    <li className="border-t border-black/15 py-3 text-center">
      <strong className="block text-5xl leading-none font-extrabold tabular-nums" aria-label={view ? `${view.remaining[team]} palavras restantes` : "Palavras restantes após iniciar"}>
        {view ? view.remaining[team] : "—"}
      </strong>
      <span className="text-xs font-semibold">Palavras restantes</span>
    </li>
    <li className="border-t border-black/15">
      <section aria-label="Mestres-espiões" className="grid min-h-36 content-start gap-2 px-2 py-2.5">
        <h3 className="text-xs font-semibold">Mestres-espiões</h3>
        <div className="h-20 overflow-y-auto overscroll-contain">{renderMembers(masters) || <p className="text-xs opacity-80">Vaga disponível</p>}</div>
        <div className="min-h-8">{selectMaster && own && (isMaster || masters.length < slots) && <Button variant="flat" size="sm" className={actionClass}
          disabled={busy} onClick={() => selectMaster(!isMaster)}>
          {isMaster ? "Liberar vaga" : "Assumir vaga"}
        </Button>}</div>
      </section>
    </li>
  </GamePlayersPanel>;
}

function GuessClock({ deadline }: { deadline: number }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    const initial = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 250);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); };
  }, [deadline]);

  if (seconds === null) return null;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return <span role="timer" aria-label="Tempo para palpites" className="text-sm tabular-nums">{clock}</span>;
}

function CurrentClue({ view, showClock }: { view: CodenamesView; showClock: boolean }) {
  const current = view.clue ? JSON.stringify([view.round, view.clue.word, view.clue.quantity]) : null;
  const clues = useLeaving(current ? [current] : []);
  return <div className="relative min-h-14 min-w-0 flex-1 text-center">
    {!current && <span className="absolute inset-0 flex items-center justify-center text-sm text-muted">Aguardando a pista</span>}
    {clues.map(({ key, leaving }) => {
      const [, word, quantity] = JSON.parse(key) as [number, string, number | "unlimited"];
      return <div className={cn("absolute inset-0 flex min-w-0 flex-wrap items-center justify-center gap-x-3 gap-y-1",
        leaving ? "motion-safe:animate-codenames-depart motion-reduce:hidden" : "motion-safe:animate-codenames-arrive")}
        key={key} aria-hidden={leaving}>
        <span className="max-w-full truncate text-2xl font-extrabold uppercase sm:text-3xl">{word}</span>
        <span className="rounded-lg bg-contrast/8 px-3 py-1 text-2xl font-extrabold tabular-nums sm:text-3xl" aria-label="Associações">{quantity === "unlimited" ? <InfinityIcon aria-label="Ilimitada" className="size-7" /> : quantity}</span>
        {!leaving && showClock && view.guessDeadline !== null && <GuessClock key={view.guessDeadline} deadline={view.guessDeadline} />}
        {!leaving && view.phase === "guess" && view.limit !== null && <span className="text-xs text-muted" title="Palpites restantes">{view.limit - view.guesses} restantes</span>}
      </div>;
    })}
  </div>;
}

type CodenamesTableProps = GameTableProps & {
  chooseTeam?: (team: CodenamesTeam | null) => void;
};

export function CodenamesTable({ game, room, play, controls, exit, busy, resultControl, replayControls, audio, chooseTeam }: CodenamesTableProps) {
  const state = room.state;
  const supported = "game" in state && state.game === "codenames" && "masterSlots" in state;
  return supported ? <CodenamesTableView game={game} room={room} view={state} play={play} busy={busy} controls={controls} exit={exit} audio={audio} chooseTeam={chooseTeam} resultControl={resultControl} replayControls={replayControls} /> : null;
}

function CodenamesTableView({ game, room, view, play, controls, exit, busy, resultControl, replayControls, audio, chooseTeam }: Omit<CodenamesTableProps, "viewerId"> & { view: CodenamesView }) {
  const master = view.viewer ? view.players[view.viewer.seat] : null;
  const active = !!master?.team && view.team === master.team && room.status === "playing";
  const live = !!view.viewer && room.status === "playing";
  const clue = active && master.master && view.phase === "clue";
  const guessing = active && !view.viewer?.exposed && view.phase === "guess";
  const selected = view.viewer ? view.cards.findIndex(card => card.signals.includes(view.viewer!.seat)) : -1;
  const turns = useRef({ revealed: 0, ready: false, code: "" });
  const revealed = view.cards.filter(card => card.revealed).length;
  useEffect(() => {
    const previous = turns.current;
    if (previous.code === room.code) {
      if (revealed > previous.revealed) audio?.play("card");
      if ((clue || guessing) && !previous.ready) audio?.play("turn");
    }
    turns.current = { revealed, ready: !!(clue || guessing), code: room.code };
  }, [audio, clue, guessing, revealed, room.code]);
  const act = (action: Action) => {
    const request = { ...action, game: "codenames" as const };
    void play(request);
  };
  const missing = (["brand", "secondary"] as const).flatMap(team => {
    const present = view.players.filter(person => person.present && person.team === team);
    if (!present.some(person => person.master)) return [`A ${teamLabels[team]} precisa de um mestre-espião`];
    if (!present.some(person => !person.master)) return [`A ${teamLabels[team]} precisa de um agente`];
    return [];
  })[0];
  const status = view.winner ? `${teamLabels[view.winner]} venceu a rodada`
    : missing ?? (clue ? "Envie uma pista para sua equipe"
      : guessing ? selected >= 0 ? "Confirme sua escolha" : "Escolha as palavras relacionadas à pista"
      : active && master?.master ? "Sua equipe está escolhendo as palavras"
      : master?.team ? "Aguardando a equipe adversária"
      : `${teamLabels[view.team]} · ${view.phase === "clue" ? "Preparando a pista" : "Escolhendo palavras"}`);
  const roster = (team: CodenamesTeam) => <CodenamesTeamPanel team={team} view={view} members={room.participants} chooseTeam={chooseTeam} play={live ? act : undefined} busy={busy} />;
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development && <Badge>Desenvolvimento</Badge>}</>;
  const headerControls = <GameControls audio={audio} exit={exit}>{controls}</GameControls>;
  const displayTeam = view.winner ?? view.team;
  return <div className="relative isolate">
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-clip mask-[linear-gradient(to_bottom,transparent,black_15%_75%,transparent)]" aria-hidden="true">
      <div data-codenames-ambient={displayTeam} className={cn(
        "absolute inset-x-[8%] top-4 h-[min(70dvh,42rem)] rounded-[50%] opacity-[0.19] blur-[clamp(3rem,10vw,10rem)]",
        "motion-safe:transition-[background-color] motion-safe:duration-420 motion-safe:ease-[ease]",
        displayTeam === "brand" ? "bg-brand" : "bg-secondary",
      )} />
    </div>
    <GameTableLayout topContent={<div className="grid gap-2">
      <MatchHeader identity={identity} controls={headerControls}><div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div></MatchHeader>
      <p role="status" className={cn("flex min-h-12 items-center justify-center rounded-2xl bg-contrast/6 px-3 py-2 text-center text-sm font-medium",
        displayTeam === "brand" ? "text-brand" : "text-secondary")}>{status}</p>
    </div>} leftAside={roster("brand")} aside={roster("secondary")} history={view.history.map(event => ({
      message: historyMessage(event, view),
      player: "seat" in event ? playerProfile(room.participants, event.seat, view.players[event.seat]?.name ?? "Participante") : undefined,
    }))}>
      <div className="grid min-w-0 gap-2" data-word-board>
        <div className="@container/codenames grid grid-cols-5 gap-1.5 perspective-[850px] sm:gap-3" key={room.code} aria-label="Tabuleiro">
          {view.cards.map((card, index) => <WordCard key={index} card={card} index={index} players={view.players} members={room.participants}
            showSignals={!!view.viewer} enabled={guessing && !busy && !card.revealed} selected={index === selected} onChoose={() => act({ type: "word-signal", turn: view.round, cell: index })}
            onConfirm={guessing && !card.revealed ? () => act({ type: "word-guess", turn: view.round, guess: view.guesses, cell: index }) : undefined} />)}
        </div>
        <div data-codenames-clue-bar className="flex min-h-24 w-full flex-wrap items-center justify-center gap-2 rounded-panel bg-contrast/6 p-2 sm:p-3 [&_[data-game-actions]]:w-full [&_[data-game-action-panel]]:w-full">
        {!clue && <CurrentClue view={view} showClock={!replayControls} />}
        {guessing && !replayControls && <Button variant="secondary" disabled={busy || !view.guesses}
          onClick={() => act({ type: "word-pass", turn: view.round, guess: view.guesses })}>Passar a vez</Button>}
        {replayControls}
        {!replayControls && (clue || resultControl || (live && view.viewer?.exposed && !master?.master)) && <GameActionBar contained status={live && view.viewer?.exposed && !master?.master ? "Você está assistindo e pode voltar a jogar na próxima rodada." : undefined}>
          {resultControl}
          {clue && <form key={view.round} className="flex w-full min-w-0 max-w-full items-center justify-center gap-2" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const quantity = data.get("quantity");
            const parsed = codenamesClueSchema.safeParse({ word: data.get("word"), quantity: quantity === "unlimited" ? quantity : Number(quantity) });
            const input = event.currentTarget.elements.namedItem("word");
            if (!parsed.success && input instanceof HTMLInputElement) { input.setCustomValidity(parsed.error.issues[0].message); input.reportValidity(); return; }
            if (parsed.success) act({ type: "word-clue", turn: view.round, clue: parsed.data });
          }}>
            <Input aria-label="Pista" name="word" placeholder="Escreva uma pista" className="w-0 min-w-0 flex-1 text-center font-bold sm:text-xl" autoComplete="off" maxLength={24} required disabled={busy}
              onInput={event => event.currentTarget.setCustomValidity("")} />
            <Select aria-label="Associações" name="quantity" defaultValue="1" disabled={busy} className="w-16 shrink-0">
              <option value="0">0</option>
              {Array.from({ length: 9 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
              <option value="unlimited">∞</option>
            </Select>
            <Button type="submit" disabled={busy}>Enviar pista</Button>
          </form>}
        </GameActionBar>}
        </div>
      </div>
    </GameTableLayout>
  </div>;
}
