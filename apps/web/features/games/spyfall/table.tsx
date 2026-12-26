"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleHelp, Pause, Play, Shield, Trophy, VenetianMask } from "lucide-react";
import { spyfallLocalCardSchema, type SpyfallTableAction, type SpyfallTableView } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { managementRequest } from "@/features/admin/management-api";
import { GameOptionButton } from "../game-option-button";
import { cn } from "@/lib/utils";
import { GameActionBar } from "../game-action-bar";
import { GameControls } from "../game-controls";
import { GamePlayerRow, GamePlayersPanel } from "../game-players-panel";
import { GameTableLayout } from "../game-table-layout";
import type { GamePresentation, GameTableProps } from "../game-module";
import { playerProfile } from "../player-name";
import { useResultDialog } from "../use-result-dialog";

import { LocationArtwork, LocationCard, type LocationAppearance } from "./location-card";
import { useLocationMarks } from "./use-location-marks";

const reasons = {
  "all-spies-out": "Todos os espiões foram descobertos ou eliminados.",
  "correct-guess": "Um espião acertou o local.",
  "civilian-convicted": "A votação condenou um civil.",
  time: "O tempo acabou com espiões ainda em jogo.",
  canceled: "O host cancelou a partida.",
};

function Reveal({ reveal, players }: { reveal: NonNullable<SpyfallTableView["reveal"]>; players: SpyfallTableView["players"] }) {
  return <div className="mt-4 grid gap-4">
    <div>
      <p className="text-lg font-semibold">{reveal.winner === "spies" ? "Vitória dos espiões" : reveal.winner === "agents" ? "Vitória dos agentes" : "Sem vencedores"}</p>
      <p className="text-sm text-muted">{reasons[reveal.reason]}</p>
    </div>
    <div>
      <p className="text-sm text-muted">Local verdadeiro</p>
      <p className="text-xl font-semibold">{reveal.location}</p>
    </div>
    <dl className="divide-y divide-contrast/10">
      {reveal.roles.map((role, seat) => (
        <div key={seat} className="flex justify-between gap-4 py-2 text-sm">
          <dt className="wrap-anywhere">{players[seat].name}</dt>
          <dd className="flex items-center justify-end gap-3 text-right">
            <span className={cn("capitalize", role ? "text-muted" : "font-semibold text-brand")}>{role ?? "Espião"}</span>
            {reveal.points && <span className="shrink-0 font-semibold tabular-nums">{reveal.points[seat]} pts</span>}
          </dd>
        </div>
      ))}
    </dl>
  </div>;
}

function ResultDetails({ state, reveal, participants }: {
  state: SpyfallTableView;
  reveal: NonNullable<SpyfallTableView["reveal"]>;
  participants: GameTableProps["room"]["participants"];
}) {
  const [elapsed, setElapsed] = useState(0);
  const scores = reveal.points;
  const hasScores = scores !== undefined;
  const rows = reveal.roles.map((role, seat) => ({ role, seat, won: state.winners.includes(seat) }))
    .sort((a, b) => Number(b.won) - Number(a.won));
  const image = state.locationCards?.find(location => location.name === reveal.location)?.imageUrl;
  const title = reveal.winner === "spies" ? "Vitória dos espiões"
    : reveal.winner === "agents" ? "Vitória dos civis" : "Partida cancelada";

  useEffect(() => {
    if (!hasScores || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const duration = 420 + (rows.length - 1) * 25;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      setElapsed(Math.min(duration, now - start));
      if (now - start < duration) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [hasScores, rows.length]);

  return <div className="grid gap-4">
    <header className="px-9 text-center">
      {reveal.winner && <Trophy aria-hidden="true" className={cn("mx-auto mb-2 size-6",
        reveal.winner === "spies" ? "text-brand" : "text-secondary")} />}
      <DialogTitle className="p-0 text-2xl font-bold leading-tight">{title}</DialogTitle>
      <DialogDescription className="mt-1">{reasons[reveal.reason]}</DialogDescription>
    </header>

    <div className={cn("relative isolate flex min-h-20 flex-col justify-end overflow-hidden rounded-panel bg-contrast/6 px-4 py-3",
      image && "min-h-28 bg-cover bg-center text-white")} data-spyfall-secret-location
      style={image ? { backgroundImage: `linear-gradient(to top, rgb(0 0 0 / 85%), rgb(0 0 0 / 10%)), url("${image}")` } : undefined}>
      <span className={cn("text-xs font-medium text-muted", image && "text-white/85")}>Local secreto</span>
      <span className="text-lg font-semibold wrap-anywhere">{reveal.location}</span>
    </div>

    <ul aria-label="Jogadores e papéis" className="grid gap-2">
      {rows.map(({ role, seat, won }, index) => {
        const profile = playerProfile(participants, seat, state.players[seat].name);
        const RoleIcon = role === null ? VenetianMask : Shield;
        const points = scores?.[seat];
        const progress = Math.max(0, Math.min(1, (elapsed - index * 25) / 420));
        return <li key={seat} data-winner={won || undefined}
          className={cn("flex min-w-0 items-center gap-2.5 rounded-xl border border-transparent bg-contrast/4 px-2.5 py-2 motion-safe:animate-dialog-overlay-in",
            won && (role === null ? "border-brand/35 bg-brand/8" : "border-secondary/35 bg-secondary/10"))}
          style={{ animationDelay: `${index * 25}ms` }}>
          <ProfileAvatar profile={profile} size="sm" className="shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-tight wrap-anywhere">{profile.name}</p>
            <p className="mt-0.5 flex items-start gap-1 text-xs leading-tight text-muted">
              <RoleIcon aria-hidden="true" className={cn("size-3.5 shrink-0", role === null ? "text-brand" : "text-secondary")} />
              <span className="wrap-anywhere">{role === null ? "Espião" : `Civil · ${role}`}</span>
            </p>
          </div>
          {won && <span role="img" aria-label="Vencedor" className={role === null ? "text-brand" : "text-secondary"}>
            <Trophy aria-hidden="true" className="size-4" />
          </span>}
          {points !== undefined && <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
            <span className="sr-only">{points} {points === 1 ? "ponto" : "pontos"}</span>
            <span aria-hidden="true" className="motion-reduce:hidden">{Math.round(points * progress)} pts</span>
            <span aria-hidden="true" className="hidden motion-reduce:inline">{points} pts</span>
          </span>}
        </li>;
      })}
    </ul>
  </div>;
}

function IdentityCard({ identity, location }: { identity: SpyfallTableView["identity"]; location?: LocationAppearance }) {
  const Symbol = identity ? VenetianMask : CircleHelp;
  return <div className="relative flex min-w-0 items-center gap-4">
    {identity?.spy !== false && <div className="grid size-12 shrink-0 place-items-center rounded-panel bg-secondary/12 text-secondary @lg:size-14">
      <Symbol className="size-7" aria-hidden="true" />
    </div>}
    {identity ? <div className="min-w-0">
      <p className="text-xl leading-tight font-semibold wrap-anywhere @lg:text-2xl">{identity.spy ? "Espião" : identity.location}</p>
      {!identity.spy && <p className={cn("text-sm font-medium text-muted capitalize", location?.imageUrl && "text-white/80")}>{identity.role}</p>}
    </div> : <p className="text-sm text-muted">Carta privada</p>}
  </div>;
}

function useElapsed(state: SpyfallTableView, live: boolean) {
  const { deadline, serverNow } = state.clock;
  const limit = Math.max(deadline ?? 0, state.ballot?.deadline ?? 0, state.accuseAfter);
  const [sample, setSample] = useState({ serverNow, elapsed: 0 });
  useEffect(() => {
    if (!live || limit <= serverNow) return;
    const start = performance.now();
    const tick = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setSample({ serverNow, elapsed });
      if (serverNow + elapsed >= limit) window.clearInterval(tick);
    }, 200);
    return () => window.clearInterval(tick);
  }, [live, limit, serverNow]);
  return live && sample.serverNow === serverNow ? sample.elapsed : 0;
}

export function SpyfallTableBoard({ state, seconds = Math.ceil(state.clock.remaining / 1000), viewerSeat, cardIdentity, markKey, cardActions, guess, showReveal = true }: {
  state: SpyfallTableView;
  seconds?: number;
  viewerSeat?: number;
  cardIdentity?: SpyfallTableView["identity"];
  markKey?: string;
  cardActions?: ReactNode;
  guess?: { selected?: number; select: (location: number) => void };
  showReveal?: boolean;
}) {
  const { marked, toggle } = useLocationMarks(markKey);
  const guessing = state.guessingSeat !== undefined;
  const time = [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
  const candidate = cardIdentity ?? state.identity;
  const identity = candidate && candidate.seat === viewerSeat ? candidate : null;

  const locations: LocationAppearance[] = state.locationCards ?? state.locations.map(name => ({ name }));
  const identityLocation = identity?.spy === false ? locations.find(location => location.name === identity.location) : undefined;

  return <div className="@container flex min-w-0 grow flex-col gap-3" data-testid="spyfall-table" aria-label="Mesa de Spyfall">
    <div className="grid gap-3 @lg:grid-cols-2">
      <Card className={cn("relative isolate flex min-h-28 min-w-0 flex-col justify-center gap-3 overflow-hidden px-4 @lg:px-6",
        identityLocation?.imageUrl && "bg-[#18181c] text-white")}>
        <LocationArtwork imageUrl={identityLocation?.imageUrl} />
        <IdentityCard identity={identity} location={identityLocation} />
        {cardActions && <div className="relative">{cardActions}</div>}
      </Card>
      <Card className="flex min-h-24 flex-col gap-3 @lg:min-h-28">
        <p role="timer" aria-label="Tempo restante" className="my-auto text-center text-5xl tabular-nums">{time}</p>
        <progress aria-label="Progresso do cronômetro" max={state.clock.duration} value={Math.min(state.clock.duration, seconds * 1000)}
          className="h-1 w-full appearance-none overflow-hidden rounded-full bg-contrast/6 [&::-webkit-progress-bar]:bg-contrast/10 [&::-webkit-progress-value]:bg-brand [&::-moz-progress-bar]:bg-brand" />
      </Card>
    </div>
    {state.guessingSeat !== undefined && <div role="status" className="space-y-1 text-sm">
      <p className="font-semibold">{state.players[state.guessingSeat].name} se revelou como espião e está tentando adivinhar o local</p>
      <p className="text-muted">{guess ? "Selecione uma carta e confirme seu palpite." : "Aguarde a confirmação do palpite."}</p>
    </div>}
    <div className="flex min-w-0 grow flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <h2 className="flex items-center gap-2 text-base font-semibold @xl:text-lg">Locais</h2>
        <span className="text-muted">
          {locations.length} locais
        </span>
      </div>
      <ul className="grid grow auto-rows-[minmax(3.75rem,1fr)] grid-cols-1 gap-2 @xs:grid-cols-2 @xl:grid-cols-3 @3xl:grid-cols-4 @4xl:grid-cols-5 @5xl:grid-cols-6">
        {locations.map((location, index) => <li key={location.name} className="min-w-0">
          <LocationCard location={location} discarded={!guess && marked.includes(location.name)}
            selected={guess ? guess.selected === index : undefined}
            onToggle={guess ? () => guess.select(index) : !guessing && markKey ? () => toggle(location.name) : undefined} />
        </li>)}
      </ul>
    </div>
    {state.reveal && showReveal && <Card><Reveal reveal={state.reveal} players={state.players} /></Card>}
  </div>;
}

function SpyfallTable(props: GameTableProps) {
  if (!("clock" in props.room.state)) return null;
  return <SpyfallDesk key={`${props.room.id}:${props.viewerId}`} {...props} state={props.room.state} />;
}

function SpyfallDesk({ state, game, room, viewerId, busy, controls, exit, play, resultControl, replayControls }: GameTableProps & {
  state: SpyfallTableView;
}) {
  const { participants } = room;
  const resultDialog = useResultDialog("spyfall", room.id, !!state.reveal && !replayControls);
  const [localSeat, setLocalSeat] = useState<number>();
  const [localIdentity, setLocalIdentity] = useState<SpyfallTableView["identity"]>(null);
  const [loadingCard, setLoadingCard] = useState(false);
  const [cardError, setCardError] = useState("");
  const [guessSelection, setGuessSelection] = useState<{ seat: number; location: number }>();
  const sectionRef = useRef<HTMLElement>(null);
  const cardRequest = useRef(0);
  const live = room.status === "playing" && !replayControls;
  const host = !!viewerId && viewerId === room.hostId;
  const ownSeat = participants.find(person => person.userId === viewerId)?.seat;
  const localSeats = state.localSeats;
  const viewerSeat = localSeats?.length ? localSeat : ownSeat;
  const ownsSeat = viewerSeat !== undefined && (viewerSeat === ownSeat || localSeats?.includes(viewerSeat));
  const markKey = live && ownsSeat && viewerId ? `croebet:spyfall:marks:${viewerId}:${room.id}:${viewerSeat}` : undefined;
  const elapsed = useElapsed(state, live);
  const now = state.clock.serverNow + elapsed;
  const seconds = Math.ceil(Math.max(0, state.clock.deadline === null ? state.clock.remaining : state.clock.deadline - now) / 1000);
  const ballot = state.ballot;
  const voteTime = ballot ? Math.max(0, Math.ceil((ballot.deadline - now) / 1000)) : 0;
  const actingSeat = live && ownsSeat && !state.players[viewerSeat]?.eliminated ? viewerSeat : undefined;
  const guessingSeat = state.guessingSeat;
  const isGuessing = guessingSeat !== undefined;
  const canConfirmGuess = guessingSeat !== undefined && guessingSeat === actingSeat;
  const selectedGuess = guessSelection && guessSelection.seat === guessingSeat ? guessSelection.location : undefined;
  const voted = localSeats?.length ? state.localVoted?.includes(viewerSeat ?? -1) : state.voted;
  const options = state.players.flatMap((player, seat) => !player.eliminated && seat !== actingSeat ? [{ value: seat, label: player.name }] : []);
  const hasPlay = actingSeat !== undefined && !ballot && !isGuessing && seconds > 0 && state.clock.status !== "ready";
  const canGuess = hasPlay && !room.cancellation && (localSeats?.length ? localIdentity : state.identity)?.spy === true;
  const canAccuse = hasPlay && now >= state.accuseAfter && options.length > 0;

  function selectSeat(seat: number | undefined) {
    cardRequest.current++;
    setLocalSeat(seat);
    setLocalIdentity(null);
    setLoadingCard(false);
    setCardError("");
  }

  async function revealCard(seat: number) {
    const generation = ++cardRequest.current;
    setLoadingCard(true);
    setCardError("");
    try {
      const result = await managementRequest(`/matches/${room.code}/local-identity`, spyfallLocalCardSchema, "POST", { matchId: room.id, seat });
      if (cardRequest.current === generation) setLocalIdentity(result.identity);
    } catch (error) {
      if (cardRequest.current === generation) setCardError(error instanceof Error ? error.message : "Carta indisponível.");
    } finally {
      if (cardRequest.current === generation) setLoadingCard(false);
    }
  }

  const localCards = live && localSeats?.length ? <div className="flex flex-wrap items-center gap-2">
    <Select className="w-auto max-w-full" aria-label="Jogador neste aparelho" value={viewerSeat ?? ""} onChange={event => selectSeat(event.target.value ? Number(event.target.value) : undefined)}>
      <option value="">Selecione um jogador</option>
      {[...(ownSeat === undefined ? [] : [ownSeat]), ...localSeats].map(seat => <option key={seat} value={seat}>{state.players[seat].name}</option>)}
    </Select>
    {ownsSeat && (localIdentity ? <Button size="sm" variant="secondary" onClick={() => setLocalIdentity(null)}>Ocultar carta</Button>
    : <Button size="sm" variant="secondary" loading={loadingCard} disabled={busy}
      onClick={() => void revealCard(viewerSeat)}>Revelar carta</Button>)}
    {cardError && <p role="alert" className="text-sm text-destructive">{cardError}</p>}
  </div> : undefined;

  function hostControl(control: Extract<SpyfallTableAction, { type: "spyfall-control" }>["control"]) {
    void play({ type: "spyfall-control", control });
  }

  const transferOptions = participants.filter(person => !person.localControllerId && person.userId !== viewerId)
    .map(person => ({ label: state.players[person.seat].name, value: person.seat }));
  const header = <><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development && <Badge>Dev</Badge>}</>;
  const headerControls = <GameControls exit={exit} developmentControls={controls}>
    {host && live && !isGuessing && transferOptions.length > 0 && <ChooseAction key="transfer" title="Transferir host" label="Novo host"
      options={transferOptions} busy={busy} inMenu confirm={target => void play({ type: "spyfall-transfer", target })} />}
  </GameControls>;
  const players = <GamePlayersPanel header={<h2 className="px-2 pt-2 font-semibold">Jogadores</h2>}>{state.players.map((player, seat) => {
    const person = participants.find(member => member.seat === seat);
    const detail = [viewerSeat === seat && "Você", person?.userId === room.hostId && "Host", person?.localControllerId && "Local",
      player.eliminated && "Espião eliminado", guessingSeat === seat && "Espião revelado"].filter(Boolean).join(" · ");
    return <GamePlayerRow key={seat} seat={seat} inactive={player.eliminated}
      profile={playerProfile(participants, seat, player.name)} detail={detail} />;
  })}</GamePlayersPanel>;

  const showActions = live && (isGuessing ? canConfirmGuess : ballot || host || canAccuse || canGuess);

  return <GameTableLayout aside={players} history={state.log.toReversed().map(message => ({ message }))}>
    <section ref={sectionRef} className={cn(
      "flex min-w-0 flex-col gap-3",
      !replayControls && "min-h-[calc(100dvh-var(--header-height)-1rem)]",
      (showActions || state.reveal && !replayControls) && "pb-[calc(4.5rem+env(safe-area-inset-bottom))] max-sm:pb-[calc(6rem+env(safe-area-inset-bottom))]",
    )}>
      <MatchHeader identity={header} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{header}{headerControls}</div>
      </MatchHeader>
      <SpyfallTableBoard state={state} seconds={seconds} viewerSeat={viewerSeat} cardIdentity={localIdentity}
        markKey={markKey} cardActions={localCards} showReveal={!!state.reveal}
        guess={canConfirmGuess ? { selected: selectedGuess, select: location => setGuessSelection({ seat: guessingSeat, location }) } : undefined} />
      {replayControls && <GameActionBar contained>{replayControls}</GameActionBar>}
      {showActions && <GameActionBar anchor={sectionRef} above={ballot && <Card
        className="grid gap-2 border border-contrast/10 p-3 text-center text-sm shadow-lg" role="group" aria-label="Votação">
        <p className="font-semibold">{state.players[ballot.target].name} é espião?</p>
        <p className="text-muted"><span role="timer" aria-label="Tempo da votação">{voteTime}s</span> · {ballot.submitted} de {ballot.eligible} votos</p>
        {actingSeat !== undefined && actingSeat !== ballot.target && !voted && voteTime > 0 && <div className="flex justify-center gap-2">
          {[true, false].map(yes => <Button key={String(yes)} variant={yes ? "default" : "secondary"} size="sm" disabled={busy}
            onClick={() => void play({ type: "spyfall-vote", seat: actingSeat, ballot: ballot.id, yes })}>{yes ? "Sim" : "Não"}</Button>)}
        </div>}
      </Card>} aboveClassName="pointer-events-auto w-fit max-w-full">
        {canAccuse && <ChooseAction key={`accuse:${actingSeat}`} title="Acusar jogador" label="Suspeito"
          options={options} busy={busy} confirm={target => void play({ type: "spyfall-accuse", seat: actingSeat, target })} />}
        {canGuess && <Dialog key={`guess:${actingSeat}`}>
          <DialogTrigger asChild><Button variant="secondary" disabled={busy}>Adivinhar local</Button></DialogTrigger>
          <DialogContent>
            <DialogTitle>Adivinhar local</DialogTitle>
            <DialogDescription>Você vai revelar sua identidade de espião para todos. Após confirmar, você não poderá desistir.</DialogDescription>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <DialogClose asChild><Button variant="secondary">Voltar</Button></DialogClose>
              <DialogClose asChild><Button disabled={busy} onClick={() => void play({ type: "spyfall-reveal-spy", seat: actingSeat })}>
                Revelar identidade
              </Button></DialogClose>
            </div>
          </DialogContent>
        </Dialog>}
        {canConfirmGuess && <Button disabled={busy || selectedGuess === undefined}
          onClick={() => { if (selectedGuess !== undefined) void play({ type: "spyfall-guess", seat: guessingSeat, location: selectedGuess }); }}>
          Confirmar palpite
        </Button>}
        {host && !isGuessing && <>
          {!ballot && state.clock.status === "ready" && <Button disabled={busy} onClick={() => hostControl("start-timer")}><Play className="size-4" aria-hidden="true" />Iniciar cronômetro</Button>}
          {!ballot && state.clock.status === "running" && seconds > 0 && <Button variant="secondary" disabled={busy} onClick={() => hostControl("pause-timer")}><Pause className="size-4" aria-hidden="true" />Pausar</Button>}
          {!ballot && state.clock.status === "paused" && seconds > 0 && <Button disabled={busy} onClick={() => hostControl("resume-timer")}><Play className="size-4" aria-hidden="true" />Retomar</Button>}
        </>}
      </GameActionBar>}
      {state.reveal && !replayControls && <Dialog open={resultDialog.open} onOpenChange={resultDialog.onOpenChange}>
        <GameActionBar anchor={sectionRef}>
          <DialogTrigger asChild><Button variant="secondary">Ver resultado</Button></DialogTrigger>
          {resultControl}
        </GameActionBar>
        <DialogContent className="w-[min(28rem,calc(100%-2rem))]"
          footer={(exit || resultControl) && <div className="flex flex-wrap gap-2 [&>button]:flex-1">{exit}{resultControl}</div>}>
          <ResultDetails state={state} reveal={state.reveal} participants={participants} />
        </DialogContent>
      </Dialog>}
    </section>
  </GameTableLayout>;
}

function ChooseAction({ title, label, options, confirm, busy, inMenu = false }: {
  title: string;
  label: string;
  options: { value: number; label: string }[];
  confirm: (value: number) => void;
  busy: boolean;
  inMenu?: boolean;
}) {
  const [selection, setSelection] = useState("");
  const valid = selection !== "" && options.some(option => String(option.value) === selection);
  return <Dialog onOpenChange={open => { if (!open) setSelection(""); }}>
    <DialogTrigger asChild>{inMenu ? <GameOptionButton disabled={busy}>{title}</GameOptionButton> : <Button variant="secondary" disabled={busy}>{title}</Button>}</DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{title}</DialogTitle>
      <div className="mt-4 grid gap-4">
        <Field>{label}
          <Select value={selection} onChange={event => setSelection(event.target.value)}>
            <option value="">Selecione</option>
            {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
        </Field>
        <DialogClose asChild><Button disabled={!valid || busy} onClick={() => confirm(Number(selection))}>Confirmar</Button></DialogClose>
      </div>
    </DialogContent>
  </Dialog>;
}

export const presentation: GamePresentation = {
  managesLive: false,
  Table: SpyfallTable,
  result: () => ({ round: 1, scoreLabel: "", players: [] }),
};
