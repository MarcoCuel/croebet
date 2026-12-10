"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Aperture, Brush, Bike, Binoculars, BookOpen, Bus, CircleHelp, Drum, FerrisWheel,
  Fish, Flower, GlassWater, GraduationCap, Hotel, MapPin, MoonStar, Pause, Plane, Play, Radio,
  Rocket, Scissors, Ship, ShoppingBasket, Shirt, Square, Store, Theater, Timer, TrainFront, Trophy,
  Umbrella, VenetianMask, type LucideIcon,
} from "lucide-react";
import { spyfallLocalCardSchema, type SpyfallTableAction, type SpyfallTableView } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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

const icons: Record<string, LucideIcon> = {
  "Buteco da praça": GlassWater, "Rádio comunitária": Radio, Brechó: Shirt, Rodoviária: Bus,
  "Cinema de rua": Aperture, "Feira livre": ShoppingBasket, Biblioteca: BookOpen, Aquário: Fish,
  Circo: VenetianMask, Museu: GraduationCap, Hotel, Observatório: MoonStar, Estádio: Trophy,
  Teatro: Theater, Padaria: Store, "Escola de samba": Drum, Estaleiro: Ship, "Parque de diversões": FerrisWheel,
  Aeroporto: Plane, Praia: Umbrella, Balsa: Ship, "Oficina de bicicletas": Bike, Sebo: BookOpen,
  "Salão de beleza": Scissors, Planetário: Rocket, "Estúdio de dança": Theater, "Mercado de flores": Flower,
  "Ateliê de cerâmica": Brush, Mirante: Binoculars, "Estação de trem": TrainFront,
};

const reasons = {
  "all-spies-out": "Todos os espiões foram descobertos ou eliminados.",
  "correct-guess": "Um espião acertou o local.",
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
          <dd className={cn("text-right capitalize", role ? "text-muted" : "font-semibold text-brand")}>{role ?? "Espião"}</dd>
        </div>
      ))}
    </dl>
  </div>;
}

export function IdentityCard({ identity }: { identity: SpyfallTableView["identity"] }) {
  const LocationIcon = !identity ? CircleHelp : identity.spy ? VenetianMask : icons[identity.location] ?? MapPin;
  return <div className="flex min-w-0 items-center gap-4">
    <div className="grid size-14 shrink-0 place-items-center rounded-panel bg-secondary/12 text-secondary">
      <LocationIcon className="size-7" aria-hidden="true" />
    </div>
    {identity ? <div className="min-w-0">
      <p className="text-2xl leading-tight font-semibold wrap-anywhere">{identity.spy ? "Espião" : identity.location}</p>
      {!identity.spy && <p className="mt-1 text-sm font-medium text-muted capitalize">{identity.role}</p>}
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

export function SpyfallTableBoard({ state, seconds = Math.ceil(state.clock.remaining / 1000), viewerSeat, cardIdentity, canMark = false, cardActions, showReveal = true }: {
  state: SpyfallTableView;
  seconds?: number;
  viewerSeat?: number;
  cardIdentity?: SpyfallTableView["identity"];
  canMark?: boolean;
  cardActions?: ReactNode;
  showReveal?: boolean;
}) {
  const [marks, setMarks] = useState<Record<number, string[]>>({});
  const marked = viewerSeat === undefined ? [] : marks[viewerSeat] ?? [];
  const time = [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
  const candidate = cardIdentity ?? state.identity;
  const identity = candidate && candidate.seat === viewerSeat ? candidate : null;

  return <div className="@container grid min-w-0 gap-4" data-testid="spyfall-table" aria-label="Mesa de Spyfall">
    <div className="grid gap-4 @lg:grid-cols-2">
      <Card className="grid min-h-36 content-start gap-4 border border-brand/25 bg-linear-to-br from-brand/18 to-surface p-5">
        <h2 className="font-semibold">Sua carta</h2>
        {cardActions ?? <IdentityCard identity={identity} />}
      </Card>
      <Card className="grid min-h-36 content-start gap-3 border border-contrast/10 p-5">
        <h2 className="flex items-center gap-2 font-semibold"><Timer className="size-5 text-brand" aria-hidden="true" />Cronômetro</h2>
        <p role="timer" aria-label="Tempo restante" className="text-center text-5xl font-bold tracking-tight tabular-nums">{time}</p>
        <progress aria-label="Progresso do cronômetro" max={state.clock.duration} value={Math.min(state.clock.duration, seconds * 1000)}
          className="h-1 w-full appearance-none overflow-hidden rounded-full bg-contrast/10 [&::-webkit-progress-bar]:bg-contrast/10 [&::-webkit-progress-value]:bg-brand [&::-moz-progress-bar]:bg-brand" />
      </Card>
    </div>
    <Card className="min-w-0 border border-contrast/10 p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><MapPin className="size-5 text-brand" aria-hidden="true" />Locais possíveis</h2>
      <ul className="columns-1 gap-x-6 @xs:columns-2 @2xl:columns-3 @4xl:columns-4">
        {state.locations.map(location => {
          const crossed = marked.includes(location);
          return <li key={location} className="break-inside-avoid border-b border-contrast/10">
            {canMark ? <Button variant="flat" aria-pressed={crossed} className={cn(
              "min-h-10 w-full justify-start rounded-lg px-2 text-left font-normal whitespace-normal",
              crossed ? "text-muted line-through" : "text-foreground",
            )} onClick={() => {
              if (viewerSeat !== undefined) setMarks(current => ({
                ...current, [viewerSeat]: marked.includes(location) ? marked.filter(item => item !== location) : [...marked, location],
              }));
            }}>
              {location}
            </Button> : <span className={cn("block px-2 py-2 text-sm", crossed && "text-muted line-through")}>{location}</span>}
          </li>;
        })}
      </ul>
    </Card>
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
  const [showResult, setShowResult] = useState(true);
  const [localSeat, setLocalSeat] = useState<number>();
  const [localIdentity, setLocalIdentity] = useState<SpyfallTableView["identity"]>(null);
  const [loadingCard, setLoadingCard] = useState(false);
  const [cardError, setCardError] = useState("");
  const sectionRef = useRef<HTMLElement>(null);
  const cardRequest = useRef(0);
  const live = room.status === "playing" && !replayControls;
  const host = !!viewerId && viewerId === room.hostId;
  const ownSeat = participants.find(person => person.userId === viewerId)?.seat;
  const localSeats = state.localSeats;
  const viewerSeat = localSeats?.length ? localSeat : ownSeat;
  const ownsSeat = viewerSeat !== undefined && (viewerSeat === ownSeat || localSeats?.includes(viewerSeat));
  const elapsed = useElapsed(state, live);
  const now = state.clock.serverNow + elapsed;
  const seconds = Math.ceil(Math.max(0, state.clock.deadline === null ? state.clock.remaining : state.clock.deadline - now) / 1000);
  const ballot = state.ballot;
  const voteTime = ballot ? Math.max(0, Math.ceil((ballot.deadline - now) / 1000)) : 0;
  const actingSeat = live && ownsSeat && !state.players[viewerSeat]?.eliminated ? viewerSeat : undefined;
  const voted = localSeats?.length ? state.localVoted?.includes(viewerSeat ?? -1) : state.voted;
  const options = state.players.flatMap((player, seat) => !player.eliminated && seat !== actingSeat ? [{ value: seat, label: player.name }] : []);
  const hasPlay = actingSeat !== undefined && !ballot && seconds > 0 && state.clock.status !== "ready";
  const canGuess = hasPlay && (localSeats?.length ? localIdentity : state.identity)?.spy === true;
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

  const localCards = live && localSeats?.length ? <div className="grid gap-2">
    <Select aria-label="Jogador neste aparelho" value={viewerSeat ?? ""} onChange={event => selectSeat(event.target.value ? Number(event.target.value) : undefined)}>
      <option value="">Selecione um jogador</option>
      {[...(ownSeat === undefined ? [] : [ownSeat]), ...localSeats].map(seat => <option key={seat} value={seat}>{state.players[seat].name}</option>)}
    </Select>
    {ownsSeat && (localIdentity ? <>
      <IdentityCard identity={localIdentity} />
      <Button variant="secondary" size="sm" className="justify-self-start" onClick={() => setLocalIdentity(null)}>Ocultar carta</Button>
    </> : <Button variant="secondary" size="sm" loading={loadingCard} disabled={busy} className="justify-self-start"
      onClick={() => void revealCard(viewerSeat)}>Revelar carta</Button>)}
    {cardError && <p role="alert" className="text-sm text-destructive">{cardError}</p>}
  </div> : undefined;

  function hostControl(control: Extract<SpyfallTableAction, { type: "spyfall-control" }>["control"]) {
    void play({ type: "spyfall-control", control });
  }

  const transferOptions = participants.filter(person => !person.localControllerId && person.userId !== viewerId)
    .map(person => ({ label: state.players[person.seat].name, value: person.seat }));
  const header = <><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development && <Badge>Desenvolvimento</Badge>}</>;
  const headerControls = <GameControls exit={exit} developmentControls={controls}>
    {host && live && transferOptions.length > 0 && <ChooseAction key="transfer" title="Transferir host" label="Novo host"
      options={transferOptions} busy={busy} inMenu confirm={target => void play({ type: "spyfall-transfer", target })} />}
  </GameControls>;
  const players = <GamePlayersPanel header={<h2 className="px-2 pt-2 font-semibold">Jogadores</h2>}>{state.players.map((player, seat) => {
    const person = participants.find(member => member.seat === seat);
    const detail = [viewerSeat === seat && "Você", person?.userId === room.hostId && "Host", person?.localControllerId && "Local",
      player.eliminated && "Espião eliminado"].filter(Boolean).join(" · ");
    return <GamePlayerRow key={seat} seat={seat} inactive={player.eliminated}
      profile={playerProfile(participants, seat, player.name)} detail={detail} />;
  })}</GamePlayersPanel>;

  return <GameTableLayout aside={players} history={state.log.toReversed().map(message => ({ message }))}>
    <section ref={sectionRef} className="grid min-w-0 gap-4 pb-24">
      <MatchHeader identity={header} controls={headerControls}>
        <div className="flex flex-wrap items-center gap-2">{header}{headerControls}</div>
      </MatchHeader>
      <SpyfallTableBoard state={state} seconds={seconds} viewerSeat={viewerSeat} cardIdentity={localIdentity}
        canMark={live && ownsSeat} cardActions={localCards} showReveal={!!replayControls} />
      {replayControls && <GameActionBar contained>{replayControls}</GameActionBar>}
      {live && (ballot || host || canAccuse || canGuess) && <GameActionBar anchor={sectionRef} above={ballot && <Card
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
        {canGuess && <ChooseAction key={`guess:${actingSeat}`} title="Adivinhar local" label="Local"
          options={state.locations.map((label, value) => ({ label, value }))} busy={busy}
          confirm={location => void play({ type: "spyfall-guess", seat: actingSeat, location })} />}
        {host && <>
          {!ballot && state.clock.status === "ready" && <Button disabled={busy} onClick={() => hostControl("start-timer")}><Play className="size-4" aria-hidden="true" />Iniciar cronômetro</Button>}
          {!ballot && state.clock.status === "running" && seconds > 0 && <Button variant="secondary" disabled={busy} onClick={() => hostControl("pause-timer")}><Pause className="size-4" aria-hidden="true" />Pausar</Button>}
          {!ballot && state.clock.status === "paused" && seconds > 0 && <Button disabled={busy} onClick={() => hostControl("resume-timer")}><Play className="size-4" aria-hidden="true" />Retomar</Button>}
          <Dialog>
            <DialogTrigger asChild><Button variant="destructive" disabled={busy}><Square className="size-4" aria-hidden="true" />Cancelar partida</Button></DialogTrigger>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>Cancelar partida?</DialogTitle>
              <p className="my-4 text-sm text-muted">A partida termina sem atribuir vitórias ou derrotas.</p>
              <DialogClose asChild><Button variant="destructive" disabled={busy} onClick={() => hostControl("cancel")}>Confirmar cancelamento</Button></DialogClose>
            </DialogContent>
          </Dialog>
        </>}
      </GameActionBar>}
      {state.reveal && !replayControls && <Dialog open={showResult} onOpenChange={setShowResult}>
        <GameActionBar anchor={sectionRef}>
          <DialogTrigger asChild><Button variant="secondary">Ver resultado</Button></DialogTrigger>
          {resultControl}
        </GameActionBar>
        <DialogContent aria-describedby={undefined} footer={resultControl}>
          <DialogTitle>{state.reveal.reason === "canceled" ? "Partida cancelada" : "Partida encerrada"}</DialogTitle>
          <Reveal reveal={state.reveal} players={state.players} />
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
