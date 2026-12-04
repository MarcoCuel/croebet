"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Fingerprint, Infinity as InfinityIcon, LogOut, X } from "lucide-react";
import { codenamesClueSchema, type CodenamesAction, type CodenamesEvent, type CodenamesTeam, type CodenamesView, type MatchParticipant } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GameCard } from "../table-2d/components";
import { GamePlayersPanel } from "../game-players-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import { GameControls } from "../game-controls";
import type { GamePresentation, GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import { playerProfile } from "../player-name";
import styles from "./board.module.css";

const labels = { secondary: "Equipe Azul", brand: "Equipe Vermelha" };
const identities = { ...labels, neutral: "Neutra", assassin: "Assassina" };
const cells = {
  hidden: "bg-flip-card text-foreground",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  brand: "bg-brand text-secondary-foreground",
  neutral: "bg-contrast/12 text-foreground border-contrast/8",
  assassin: "bg-neutral-950 text-white",
};

function historyMessage(event: CodenamesEvent, view: CodenamesView) {
  const name = "seat" in event ? view.players[event.seat]?.name ?? "Participante" : "";
  switch (event.kind) {
    case "start": return `${labels[event.team]} começa a partida.`;
    case "join": return `${name} entrou na sala.`;
    case "leave": return `${name} saiu da sala.`;
    case "team": return event.team ? `${name} entrou na ${labels[event.team]}.` : `${name} passou a assistir.`;
    case "master": return event.claim ? `${name} assumiu uma vaga de mestre.` : `${name} liberou uma vaga de mestre.`;
    case "clue": return `${name} deu a pista “${event.clue.word}” · ${event.clue.quantity === "unlimited" ? "∞" : event.clue.quantity}.`;
    case "reveal": return `${name} revelou “${event.word}” · ${event.identity === event.team ? "acerto" : identities[event.identity]}.`;
    case "turn": return `Vez da ${labels[event.team]}.`;
    case "win": return `${labels[event.team]} venceu.`;
  }
}

type Action = CodenamesAction extends infer T ? T extends CodenamesAction ? Omit<T, "game"> : never : never;
function Team({ team, view, members, play, busy }: {
  team: CodenamesTeam; view: CodenamesView; members: MatchParticipant[];
  play?: (action: Action) => void; busy: boolean;
}) {
  const roster = view.players.flatMap((person, seat) => person.present && person.team === team ? [{ ...person, seat }] : []);
  const me = view.viewer ? view.players[view.viewer.seat] : undefined;
  const own = me?.team === team;
  const agents = roster.filter(person => !person.master);
  const masters = roster.filter(person => person.master);
  const renderMembers = (players: typeof roster) => players.length > 0 && (
    <ul className="flex flex-wrap justify-center gap-x-2 gap-y-2.5">
      {players.map(person => {
        const profile = playerProfile(members, person.seat, person.name);
        return <li key={person.seat} className="w-16 max-w-full">
          <ProfileLink profile={profile} className="grid justify-items-center gap-0.5 rounded-lg focus-visible:outline-2"
            aria-label={profile.name} title={profile.name}>
            <ProfileAvatar profile={profile} className="size-10 ring-1 ring-black/15" />
            <span className="block w-full truncate text-center text-xs font-semibold">{profile.name}</span>
          </ProfileLink>
        </li>;
      })}
    </ul>
  );
  const actionClass = "w-full bg-black/10 text-inherit hover:bg-black/20 hover:text-inherit";
  return <GamePlayersPanel label={labels[team]} className={cn(cells[team], "[&>ul]:space-y-0")} header={
    <div className="flex items-center justify-between gap-2 px-2 py-1.5">
      <h2 className="text-sm font-semibold">{labels[team]}</h2>
      <div className="flex items-center gap-1.5">
        {own && play && <Button variant="flat" size="icon-sm" className="text-inherit hover:bg-black/10 hover:text-inherit"
          aria-label="Sair da equipe e assistir" title="Sair da equipe e assistir" disabled={busy}
          onClick={() => play({ type: "word-team", team: null })}>
          <LogOut className="size-3.5" aria-hidden="true" />
        </Button>}
        <strong className={cn("text-3xl leading-none tabular-nums", styles.change)} key={view.remaining[team]}
          aria-label={`${view.remaining[team]} palavras restantes`}>{view.remaining[team]}</strong>
      </div>
    </div>
  }>
    <li>
      <section aria-label="Agentes" className="grid gap-2 px-2 py-2.5">
        <h3 className="text-xs font-semibold">Agentes</h3>
        {renderMembers(agents)}
        {play && !own && <Button variant="flat" size="sm" className={actionClass} disabled={busy}
          aria-label={me?.team ? `Trocar de equipe para ${labels[team]}` : `Entrar na ${labels[team]}`} onClick={() => play({ type: "word-team", team })}>
          {me?.team ? "Trocar de equipe" : "Entrar"}
        </Button>}
      </section>
    </li>
    <li className="border-t border-black/15">
      <section aria-label="Mestres-espiões" className="grid gap-2 px-2 py-2.5">
        <h3 className="flex items-center justify-between gap-2 text-xs font-semibold">Mestres-espiões
          <span className="tabular-nums opacity-80" aria-label={`${masters.length} de ${view.masterSlots} vagas ocupadas`}>
            {masters.length}/{view.masterSlots}
          </span>
        </h3>
        {renderMembers(masters)}
        {play && own && <Button variant="flat" size="sm" className={actionClass} disabled={busy}
          title={masters.length === view.masterSlots && !me.master ? "Uma vaga de mestre desconectado pode ser liberada" : undefined}
          onClick={() => play({ type: "word-master", claim: !me.master })}>
          {me.master ? "Liberar vaga" : masters.length === view.masterSlots ? "Tentar vaga" : "Assumir vaga"}
        </Button>}
      </section>
    </li>
  </GamePlayersPanel>;
}

function useLeaving<Key>(keys: Key[]) {
  const [motion, setMotion] = useState<{ keys: Key[]; leaving: Key[] }>({ keys, leaving: [] });
  const changed = keys.length !== motion.keys.length || keys.some((key, index) => key !== motion.keys[index]);
  if (changed) setMotion({ keys, leaving: motion.keys.filter(key => !keys.includes(key)) });
  useEffect(() => {
    if (!motion.leaving.length) return;
    const timer = window.setTimeout(() => setMotion(current => ({ ...current, leaving: [] })), 150);
    return () => window.clearTimeout(timer);
  }, [motion.leaving]);
  return [...keys.map(key => ({ key, leaving: false })), ...motion.leaving.map(key => ({ key, leaving: true }))];
}

function CardSignals({ seats, view, members }: { seats: number[]; view: CodenamesView; members: MatchParticipant[] }) {
  const signals = useLeaving(seats.slice(0, 4));
  return <span className="pointer-events-none relative row-start-3 flex w-full items-center justify-center -space-x-1.5 self-center sm:-space-x-1"
    aria-label={seats.map(seat => view.players[seat]?.name).join(", ") || undefined}>
    {signals.map(({ key: seat, leaving }) =>
      <span className={cn("flex", leaving ? styles.depart : styles.change)} key={seat} aria-hidden="true">
        <ProfileAvatar profile={playerProfile(members, seat, view.players[seat]?.name ?? "Participante")} className="size-[clamp(0.82rem,3.4cqi,1.75rem)] ring-1 ring-background" />
      </span>)}
    {seats.length > 4 && <span className="rounded-full bg-surface px-1 text-[0.625rem]">+{seats.length - 4}</span>}
  </span>;
}

function CurrentClue({ view }: { view: CodenamesView }) {
  const current = view.clue ? JSON.stringify([view.round, view.clue.word, view.clue.quantity]) : null;
  const clues = useLeaving(current ? [current] : []);
  return <div className="relative min-h-9 text-center">
    {clues.map(({ key, leaving }) => {
      const [, word, quantity] = JSON.parse(key) as [number, string, number | "unlimited"];
      return <div className={cn("absolute inset-0 flex items-center justify-center gap-3", leaving ? styles.depart : styles.change)}
        key={key} aria-hidden={leaving}>
        <span className="text-base font-semibold sm:text-xl">{word}</span>
        <span className="rounded-lg bg-contrast/8 px-2 py-1 text-sm tabular-nums" aria-label="Associações">{quantity === "unlimited" ? <InfinityIcon aria-label="Ilimitada" className="size-4" /> : quantity}</span>
        {!leaving && view.phase === "guess" && view.limit !== null && <span className="text-xs text-muted" title="Palpites restantes">{view.limit - view.guesses} restantes</span>}
      </div>;
    })}
  </div>;
}

function WordCard({ card, index, view, members, enabled, play, selected }: {
  card: CodenamesView["cards"][number]; index: number; view: CodenamesView;
  members: MatchParticipant[]; enabled: boolean; play: () => void; selected: boolean;
}) {
  const label = card.identity ? `${card.word} · ${identities[card.identity]}` : card.word;
  return <GameCard disabled={!enabled} label={label} selected={enabled ? selected : undefined}
    data-word-card data-revealed={card.revealed} data-identity={card.identity ?? "hidden"}
    onChoose={play} style={{ "--cell-index": index } as CSSProperties}
    className={cn("relative min-w-0 overflow-visible rounded-panel border-0 focus-visible:z-10 disabled:opacity-100", styles.card)}>
    <Card asChild className={cn(styles.face, "absolute inset-0 grid grid-rows-[1fr_auto_1fr] place-items-center rounded-[inherit] px-1 py-0.5 sm:px-3",
      cells[card.identity ?? "hidden"], selected && "ring-2 ring-inset ring-secondary")}>
      <span>
        <span data-word-label data-long-word={card.word.length > 12 || undefined} className={styles.word}>{card.word}</span>
        {card.identity === "assassin" && <X aria-hidden="true" className="absolute top-1.5 right-1.5 size-3 text-white drop-shadow-sm" />}
        {card.revealed && card.identity !== "assassin" && <Fingerprint aria-hidden="true" className="absolute top-1.5 right-1.5 hidden size-3 text-white/85 drop-shadow-sm sm:block" />}
        {view.viewer && <CardSignals seats={card.signals} view={view} members={members} />}
      </span>
    </Card>
  </GameCard>;
}

function Board({ game, room, play, controls, exit, busy, resultControl, replayControls, audio }: GameTableProps) {
  const state = room.state;
  const supported = "game" in state && state.game === "codenames" && "masterSlots" in state;
  return supported ? <BoardView game={game} room={room} view={state} play={play} busy={busy} controls={controls} exit={exit} audio={audio} resultControl={resultControl} replayControls={replayControls} /> : null;
}

function BoardView({ game, room, view, play, controls, exit, busy, resultControl, replayControls, audio }: Omit<GameTableProps, "viewerId"> & { view: CodenamesView }) {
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
  const status = view.winner ? `${labels[view.winner]} venceu` : `${labels[view.team]} · ${view.phase === "clue" ? "Preparando a pista" : "Escolhendo palavras"}`;
  const roster = (team: CodenamesTeam) => <Team team={team} view={view} members={room.participants} play={live ? act : undefined} busy={busy} />;
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development && <Badge>Desenvolvimento</Badge>}</>;
  const headerControls = <GameControls audio={audio} exit={exit}>{controls}</GameControls>;
  const displayTeam = view.winner ?? view.team;
  return <div className="relative isolate">
    <div className={styles.ambient} aria-hidden="true">
      <div data-codenames-ambient={displayTeam} className={cn(styles.glow, displayTeam === "brand" ? "bg-brand" : "bg-secondary")} />
    </div>
    <GameTableLayout leftAside={roster("brand")} aside={roster("secondary")} history={view.history.map(event => ({
      message: historyMessage(event, view),
      player: "seat" in event ? playerProfile(room.participants, event.seat, view.players[event.seat]?.name ?? "Participante") : undefined,
    }))}>
      <div className="grid min-w-0 gap-2" data-word-board>
        <MatchHeader identity={identity} controls={headerControls}><div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div></MatchHeader>
        <p role="status" className={cn("text-center text-sm font-medium", styles.change,
          displayTeam === "brand" ? "text-brand" : "text-secondary")} key={`${view.round}:${view.phase}`}>{status}</p>
        <div className={cn("grid grid-cols-[repeat(5,minmax(0,1fr))] gap-1.5 sm:gap-3", styles.board)} key={room.code} aria-label="Tabuleiro">
          {view.cards.map((card, index) => <WordCard key={index} card={card} index={index} view={view} members={room.participants}
            enabled={guessing && !busy && !card.revealed} selected={index === selected} play={() => act({ type: "word-signal", turn: view.round, cell: index })} />)}
        </div>
        <CurrentClue view={view} />
        {replayControls}
        {!replayControls && <GameActionBar contained status={live && view.viewer?.exposed && !master?.master ? "Você viu o mapa e pode voltar a ser mestre neste tabuleiro." : undefined}>
          {resultControl}
          {clue && <form key={view.round} className="flex max-w-full flex-wrap items-center justify-center gap-2" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const quantity = data.get("quantity");
            const parsed = codenamesClueSchema.safeParse({ word: data.get("word"), quantity: quantity === "unlimited" ? quantity : Number(quantity) });
            const input = event.currentTarget.elements.namedItem("word");
            if (!parsed.success && input instanceof HTMLInputElement) { input.setCustomValidity(parsed.error.issues[0].message); input.reportValidity(); return; }
            if (parsed.success) act({ type: "word-clue", turn: view.round, clue: parsed.data });
          }}>
            <Input aria-label="Pista" name="word" placeholder="Escreva uma pista" className="w-44" autoComplete="off" maxLength={24} required disabled={busy}
              onInput={event => event.currentTarget.setCustomValidity("")} />
            <Select aria-label="Associações" name="quantity" defaultValue="1" disabled={busy} className="w-auto">
              <option value="0">0</option>
              {Array.from({ length: 9 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
              <option value="unlimited">Ilimitada</option>
            </Select>
            <Button type="submit" disabled={busy}>Enviar pista</Button>
          </form>}
          {guessing && <>
            <Button disabled={busy || selected < 0} onClick={() => act({ type: "word-guess", turn: view.round, guess: view.guesses, cell: selected })}>
              {selected >= 0 ? `Confirmar ${view.cards[selected].word}` : "Confirmar palavra"}
            </Button>
            <Button variant="secondary" disabled={busy || !view.guesses} onClick={() => act({ type: "word-pass", turn: view.round, guess: view.guesses })}>Encerrar turno</Button>
          </>}
        </GameActionBar>}
      </div>
    </GameTableLayout>
  </div>;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table: Board,
  result: room => {
    const state = room.state;
    if ("masterSlots" in state) return {
      round: state.round, scoreLabel: "Palavras restantes", players: [],
      teamWinner: state.winner ? labels[state.winner] : undefined,
      teams: (["brand", "secondary"] as const).map(team => ({ name: labels[team], remaining: state.remaining[team], winner: state.winner === team })),
    };
    return { round: 1, scoreLabel: "", players: [] };
  },
};
