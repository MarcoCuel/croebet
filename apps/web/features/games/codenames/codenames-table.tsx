"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowBigUp, Infinity as InfinityIcon, LogOut } from "lucide-react";
import { clueQuantitySchema, codenamesClueSchema, type CodenamesAction, type CodenamesTeam, type CodenamesView, type MatchParticipant } from "@croebet/shared";
import { MatchHeader } from "@/components/layout/match-navbar";
import { Badge } from "@/components/ui/badge";
import { GamePlayersPanel } from "../game-players-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { cn } from "@/lib/utils";
import { GameActionBar, GameActionPlayer } from "../game-action-bar";
import { GameControls } from "../game-controls";
import type { GameTableProps } from "../game-module";
import { GameTableLayout } from "../game-table-layout";
import type { GameResultSummary } from "../game-result";
import { MatchResult } from "../match-result";
import { playerProfile } from "../player-name";
import { GameCard } from "../table-2d/components";
import { identityBackgrounds } from "./colors";
import { codenamesHistory } from "./history";
import { teamLabels } from "./labels";
import { bebasNeue } from "./typography";
import { useLeaving } from "./use-leaving";
import { WordCard } from "./word-card";

const centeredBoard = "mx-auto w-full max-w-(--game-table-center-width)";
const maxClueQuantity = clueQuantitySchema.options[0].maxValue ?? 9;
const clueLabel = "rounded-xl bg-black/40";

function WaitingForClue({ view, members }: { view: CodenamesView; members: MatchParticipant[] }) {
  const masters = view.players.flatMap((person, seat) =>
    person.present && person.team === view.team && person.master ? [{ seat, name: person.name }] : []);
  if (!masters.length) return "Aguardando a próxima pista";

  return <>
    {masters.map(({ seat, name }) => <GameActionPlayer key={seat} profile={playerProfile(members, seat, name)} />)}
    <span>{masters.length === 1 ? "deve dar a pista" : "podem dar a pista"}</span>
  </>;
}

type Action = CodenamesAction extends infer T ? T extends CodenamesAction ? Omit<T, "game"> : never : never;
export function CodenamesTeamPanel({ team, view, members, waitingTeams, waitingMasters, waitingSlots = 1, viewerId, chooseTeam, chooseMaster, play, busy, remaining = view?.remaining[team] }: {
  team: CodenamesTeam; view?: CodenamesView; members: MatchParticipant[];
  waitingTeams?: Record<string, CodenamesTeam | null>;
  waitingMasters?: string[];
  waitingSlots?: number;
  viewerId?: string;
  chooseTeam?: (team: CodenamesTeam | null) => void;
  chooseMaster?: (claim: boolean) => void;
  play?: (action: Action) => void;
  busy: boolean;
  remaining?: number;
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
            <ProfileAvatar profile={profile} size="md" />
            <span data-profile-name className="block w-fit max-w-full truncate text-center text-xs font-semibold">{profile.name}</span>
          </ProfileLink>
        </li>;
      })}
    </ul>
  );
  const actionClass = "w-full bg-white text-black";
  const rolePanelClass = cn("grid h-41 grid-rows-[auto_minmax(0,1fr)] gap-2 rounded-panel px-2 py-2.5 text-center", identityBackgrounds[team]);
  const rosterClass = "grid content-center-safe overflow-y-auto overscroll-contain";
  return <GamePlayersPanel role="region" label={teamLabels[team]} showSpectators={team === "secondary"} className="overflow-visible [&>ul]:grid [&>ul]:gap-3 [&>ul]:space-y-0">
    <li>
      <section aria-label="Agentes" className={rolePanelClass}>
        <div className="relative grid min-h-8 place-items-center px-8">
          <h3 className="text-xs font-semibold">Agentes</h3>
          {own && selectTeam && <Button variant="flat" size="icon-sm" className="absolute right-0 text-inherit hover:bg-black/10 hover:text-inherit"
            aria-label="Sair da equipe e assistir" title="Sair da equipe e assistir" disabled={busy}
            onClick={() => selectTeam(null)}>
            <LogOut className="size-3.5" aria-hidden="true" />
          </Button>}
        </div>
        <div className={rosterClass} data-lenis-prevent>{renderMembers(agents) || <p className="text-xs opacity-80">Aguardando agentes</p>}</div>
        {selectTeam && !own && <Button size="sm" className={actionClass} disabled={busy}
          aria-label={viewerTeam ? `Trocar de equipe para ${teamLabels[team]}` : `Entrar na ${teamLabels[team]}`} onClick={() => selectTeam(team)}>
          {viewerTeam ? "Trocar de equipe" : "Entrar"}
        </Button>}
      </section>
    </li>
    <li className="flex justify-center">
      <GameCard label={remaining === undefined ? "Palavras restantes após iniciar" : `${remaining} palavras restantes`}
        className={cn("flex h-20 w-36 items-center justify-center rounded-xl px-2 text-white shadow-sm", identityBackgrounds[team])}>
        <span aria-hidden="true" className="absolute inset-2 -z-10 rounded-lg bg-black/16" />
        <strong aria-hidden="true" className="text-5xl leading-none font-extrabold tabular-nums">{remaining ?? "—"}</strong>
      </GameCard>
    </li>
    <li>
      <section aria-label="Mestres-espiões" className={rolePanelClass}>
        <h3 className="grid min-h-8 place-items-center text-xs font-semibold">Mestres-espiões</h3>
        <div className={rosterClass} data-lenis-prevent>{renderMembers(masters) || <p className="text-xs opacity-80">Vaga disponível</p>}</div>
        {selectMaster && own && (isMaster || masters.length < slots) && <Button variant="flat" size="sm" className={actionClass}
          disabled={busy} onClick={() => selectMaster(!isMaster)}>
          {isMaster ? "Liberar vaga" : "Assumir vaga"}
        </Button>}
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
  return <div className="relative grid min-h-14 w-full min-w-0 place-items-center text-center">
    {clues.map(({ key, leaving }) => {
      const [, word, quantity] = JSON.parse(key) as [number, string, number | "unlimited"];
      return <div className={cn("grid w-full min-w-0 justify-items-center gap-1",
        leaving ? "pointer-events-none absolute inset-0 content-center motion-safe:animate-codenames-depart motion-reduce:hidden" : "motion-safe:animate-codenames-arrive")}
        key={key} aria-hidden={leaving}>
        <div className={cn(bebasNeue.className, "flex max-w-full gap-1.5 text-3xl leading-none font-normal sm:text-4xl")}>
          <span className={cn(clueLabel, "grid min-w-0 place-items-center px-4 py-2 wrap-anywhere uppercase")}>{word}</span>
          <span className={cn(clueLabel, "grid min-w-10 shrink-0 place-items-center px-2 py-1.5 tabular-nums sm:min-w-11")} aria-label="Associações">{quantity === "unlimited" ? <InfinityIcon aria-label="Ilimitada" className="size-5" /> : quantity}</span>
        </div>
        {!leaving && showClock && view.guessDeadline !== null && (
          <div className="text-muted"><GuessClock key={view.guessDeadline} deadline={view.guessDeadline} /></div>
        )}
      </div>;
    })}
  </div>;
}

type CodenamesTableProps = GameTableProps & {
  chooseTeam?: (team: CodenamesTeam | null) => void;
  notice?: ReactNode;
  nextRound?: { roster: (team: CodenamesTeam) => ReactNode; controls: ReactNode; result: GameResultSummary; resultPaused: boolean };
};

export function CodenamesTable({ room, ...props }: CodenamesTableProps) {
  const state = room.state;
  const supported = "game" in state && state.game === "codenames" && "masterSlots" in state;
  return supported ? <CodenamesTableView {...props} room={room} view={state} /> : null;
}

function CodenamesTableView({ game, room, view, play, controls, exit, busy, resultControl, replayControls, audio, chooseTeam, notice, nextRound }: Omit<CodenamesTableProps, "viewerId"> & { view: CodenamesView }) {
  const board = useRef<HTMLDivElement>(null);
  const ambient = useRef<HTMLDivElement>(null);
  const resultId = nextRound ? room.id : null;
  const [presentedResult, setPresentedResult] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!resultId) return;
    const animations = [
      ...board.current!.getAnimations({ subtree: true }),
      ...ambient.current!.getAnimations(),
    ].filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime));
    let active = true;
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) setPresentedResult(resultId);
    });
    return () => { active = false; };
  }, [resultId]);
  const viewer = view.viewer ? view.players[view.viewer.seat] : null;
  const active = !!viewer?.team && view.team === viewer.team && room.status === "playing";
  const live = !!view.viewer && room.status === "playing";
  const clue = active && viewer.master && view.phase === "clue";
  const draftKey = clue && !replayControls ? `${room.code}:${view.round}:${view.viewer?.seat}` : null;
  const [draft, setDraft] = useState<{ key: string | null; cells: number[]; quantity: string }>({ key: draftKey, cells: [], quantity: "1" });
  if (draft.key !== draftKey) setDraft({ key: draftKey, cells: [], quantity: "1" });
  const toggleClueCard = (index: number) => setDraft(current => {
    const cells = current.cells.includes(index)
      ? current.cells.filter(cell => cell !== index)
      : [...current.cells, index];
    return { ...current, cells, quantity: String(cells.length) };
  });
  const guessing = active && !view.viewer?.exposed && view.phase === "guess";
  const viewerSeat = view.viewer?.seat;
  const hasSignals = viewerSeat !== undefined && view.cards.some(card => card.signals.includes(viewerSeat));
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
  let status: ReactNode;
  if (view.winner) status = `${teamLabels[view.winner]} venceu a rodada`;
  else if (clue) status = "Envie uma pista para sua equipe";
  else if (view.phase === "clue") status = <WaitingForClue view={view} members={room.participants} />;
  else if (guessing) status = hasSignals ? "Confirme sua escolha" : "Selecione as palavras relacionadas à pista";
  else if (active) status = "Sua equipe está escolhendo as palavras";
  else if (viewer?.team) status = "A equipe adversária está escolhendo as palavras";
  else status = "Palpites em andamento";

  const history = codenamesHistory(view, room.participants);
  const roster = nextRound?.roster ?? ((team: CodenamesTeam) => <CodenamesTeamPanel team={team} view={view} members={room.participants} chooseTeam={chooseTeam} play={live ? act : undefined} busy={busy} />);
  const identity = <><span data-game-title className="text-sm font-medium">{game.name}</span>{room.development ? <Badge>Dev</Badge> : room.beta ? <Badge>Beta</Badge> : null}</>;
  const headerControls = <GameControls audio={audio} exit={exit}>{controls}</GameControls>;
  const displayTeam = view.winner ?? view.team;
  const showPass = guessing && !replayControls;
  const fitViewport = !replayControls;
  return <div className="relative isolate">
    <div className={cn("pointer-events-none inset-0 -z-10 overflow-clip", fitViewport ? "fixed" : "absolute")} aria-hidden="true">
      <div ref={ambient} data-codenames-ambient={displayTeam} className={cn(
        "absolute inset-x-[20%] top-[30%] h-[min(150dvh,60rem)] rounded-[50%] opacity-[0.5] blur-[clamp(2rem,10vw,10rem)]",
        "motion-safe:transition-[background-color] motion-safe:duration-420 motion-safe:ease-[ease]",
        identityBackgrounds[displayTeam],
      )} />
    </div>
    <GameTableLayout centerWidth="66rem" fillViewport={fitViewport} topContent={<div className={cn(centeredBoard, "grid gap-2")}>
      <MatchHeader identity={identity} controls={headerControls}><div className="flex flex-wrap items-center gap-2">{identity}{headerControls}</div></MatchHeader>
      {!nextRound && <div role="status" className={cn(clueLabel, "mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 p-4 text-center leading-tight font-bold",
        fitViewport && "[@media(max-height:40rem)]:px-3 [@media(max-height:40rem)]:py-2")}>{status}</div>}
      {notice}
    </div>} leftAside={roster("brand")} aside={roster("secondary")} history={history.length ? history : undefined}>
      <div className={cn(centeredBoard, "@container/clue-bar flex min-h-0 min-w-0 flex-1 flex-col gap-3",
        fitViewport && "[@media(max-height:40rem)]:gap-1.5")} data-word-board>
        <div ref={board} className={cn("@container/codenames grid grid-cols-5 gap-1.5 perspective-[850px] sm:gap-3",
          fitViewport ? "min-h-0 flex-1 grid-rows-5 [@media(max-height:40rem)]:gap-1.5" : "shrink-0 grow grid-rows-[repeat(5,minmax(clamp(3.75rem,7cqi,5rem),1fr))]")} key={room.code} aria-label="Tabuleiro">
          {view.cards.map((card, index) => {
            const ownClueCard = !!draftKey && card.identity === viewer?.team && !card.revealed;
            const marked = ownClueCard && draft.cells.includes(index);
            const canMark = ownClueCard && (marked || draft.cells.length < maxClueQuantity);
            const signaled = viewerSeat !== undefined && card.signals.includes(viewerSeat);
            return <WordCard key={index} card={card} index={index} players={view.players} members={room.participants}
              enabled={!busy && !card.revealed && (guessing || canMark)} selected={marked || signaled} clueSelected={marked}
              onChoose={() => draftKey ? toggleClueCard(index) : act({ type: "word-signal", turn: view.round, cell: index })}
              onConfirm={guessing && !card.revealed ? () => act({ type: "word-guess", turn: view.round, guess: view.guesses, cell: index }) : undefined} />;
          })}
        </div>
        <div data-codenames-clue-bar className={cn("relative mt-auto flex min-h-24 w-full shrink-0 flex-wrap items-center justify-center gap-2 py-2 [&_[data-game-actions]]:w-full [&_[data-game-action-panel]]:w-full",
          fitViewport && "[@media(max-height:40rem)]:min-h-0 [@media(max-height:40rem)]:gap-1 [@media(max-height:40rem)]:py-0",
          showPass && "@min-[32rem]/clue-bar:px-32")}>
        {nextRound && <div className="grid justify-items-center gap-2 text-center">
          <p role="status" className="font-bold">{status}</p>
          <div className="flex flex-wrap justify-center gap-2">
            {presentedResult === resultId && <MatchResult room={room} result={nextRound.result} paused={nextRound.resultPaused} />}
            {nextRound.controls}
          </div>
        </div>}
        {!nextRound && !clue && <CurrentClue view={view} showClock={!replayControls} />}
        {showPass && <Button disabled={busy || !view.guesses}
          className="bg-tertiary @min-[32rem]/clue-bar:absolute @min-[32rem]/clue-bar:top-1/2 @min-[32rem]/clue-bar:right-0 @min-[32rem]/clue-bar:-translate-y-1/2"
          onClick={() => act({ type: "word-pass", turn: view.round, guess: view.guesses })}>Passar a vez</Button>}
        {replayControls}
        {!nextRound && !replayControls && (clue || resultControl || (live && view.viewer?.exposed && !viewer?.master)) && <GameActionBar contained status={live && view.viewer?.exposed && !viewer?.master ? "Você está assistindo e pode voltar a jogar na próxima rodada." : undefined}>
          {resultControl}
          {clue && <form key={view.round} className="mx-auto flex w-full min-w-0 max-w-xl items-center justify-center gap-2" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const quantity = data.get("quantity");
            const parsed = codenamesClueSchema.safeParse({ word: data.get("word"), quantity: quantity === "unlimited" ? quantity : Number(quantity) });
            const input = event.currentTarget.elements.namedItem("word");
            if (!parsed.success && input instanceof HTMLInputElement) { input.setCustomValidity(parsed.error.issues[0].message); input.reportValidity(); return; }
            if (parsed.success) act({ type: "word-clue", turn: view.round, clue: parsed.data });
          }}>
            <Input aria-label="Pista" name="word" placeholder="SUA DICA" className="w-0 min-w-0 flex-1 text-center font-bold sm:text-xl" autoComplete="off" maxLength={24} required disabled={busy}
              onInput={event => event.currentTarget.setCustomValidity("")} />
            <Select aria-label="Associações" name="quantity" value={draft.quantity} disabled={busy} className="w-16 shrink-0"
              onChange={event => setDraft({ ...draft, quantity: event.currentTarget.value })}>
              {Array.from({ length: maxClueQuantity + 1 }, (_, index) => <option key={index}>{index}</option>)}
              <option value="unlimited">∞</option>
            </Select>
            <Button className="bg-tertiary" type="submit" aria-label="Enviar pista" disabled={busy}><ArrowBigUp /></Button>
          </form>}
        </GameActionBar>}
        </div>
      </div>
    </GameTableLayout>
  </div>;
}
