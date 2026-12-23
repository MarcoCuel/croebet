"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Copy, LogOut } from "lucide-react";
import { continuousStartSchema, continuousTeamSchema, continuousMasterSchema, continuousMasterSlotsSchema, codenamesOptionsSchema, gameDefinitions, lobbyActionResultSchema, matchAbandonSchema,
  type CodenamesTeam, type GameAction, type GameRecord, type GameRoomSync } from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { managementRequest } from "@/features/admin/management-api";
import { AdminMatchCancelButton } from "@/features/admin/admin-match-cancel-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ContinuousBoardStart } from "./continuous-board-start";
import { GameOverview } from "../lobby-aside";
import { GameTableLayout } from "../game-table-layout";
import { CodenamesTable, CodenamesTeamPanel } from "./codenames-table";
import { presentation } from "./module";
import { GameReplay } from "../game-replay";
import { changeLobby, sendGameCommand } from "../match-api";
import { useRoomLive } from "../use-room-live";
import { MatchSpectatorsContext } from "../game-players-panel";
import { useGameAudio } from "../use-game-audio";
import { gameUrl } from "../game-url";
import { WordBank } from "./word-bank";

const definition = gameDefinitions.codenames;
const ignoreDirectory = () => {};
export function CodenamesWords() {
  const { userId, sessionReady, openLogin } = useSession();
  if (!sessionReady) return <p role="status" className="text-sm text-muted">Carregando sessão…</p>;
  return userId ? <WordBank /> : <Button onClick={openLogin}>Entrar na Croebet</Button>;
}

export function CodenamesRoom({ game, code }: { game: GameRecord; code: string }) {
  const { userId, sessionReady, openLogin, permissions } = useSession();
  const router = useRouter();
  const base = gameUrl(game.slug);
  const [snapshot, setSnapshot] = useState<{ user: string; data: GameRoomSync } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [configuringBoard, setConfiguringBoard] = useState<string | null>(null);
  const [replayCode, setReplayCode] = useState<string | null>(null);
  const pending = useRef({ room: false, decision: false });
  const { connected, spectators } = useRoomLive(code, snapshot?.data.room.version ?? 0, !!userId,
    sync => {
      if (!userId || sync.room.game !== "codenames") return;
      setSnapshot(current => {
        if (current?.user === userId && current.data.room.version > sync.room.version) return current;
        if (current?.user === userId && current.data.board?.id === sync.board?.id &&
          (current.data.board?.version ?? 0) > (sync.board?.version ?? 0)) return current;
        return { user: userId, data: sync };
      });
    },
    ignoreDirectory,
    (message, closed) => { setError(message); if (closed) router.replace(base, { scroll: false }); });
  const sync = snapshot?.user === userId ? snapshot?.data : null;
  const room = sync?.room.status === "lobby" ? sync.room : null;
  const options = room ? codenamesOptionsSchema.parse(room.options) : null;
  const ownsRoom = room?.hostId === userId;
  const inRoom = room?.participants.some(person => person.userId === userId) ?? false;
  const canStart = inRoom && ownsRoom && (!room?.development || permissions.canTestGames);
  const board = sync?.board;
  const settings = board && "masterSlots" in board.state ? board.state : null;
  const activeBoard = board && "masterSlots" in board.state && board.status !== "abandoned" ? board : null;
  const audio = useGameAudio("game", "codenames");
  const replayAvailable = activeBoard?.participants.some(person => person.userId === userId);
  const view = activeBoard && !connected && "masterSlots" in activeBoard.state && activeBoard.status === "playing"
    ? { ...activeBoard, state: { ...activeBoard.state, viewer: null,
      cards: activeBoard.state.cards.map(card => ({ ...card, identity: card.revealed ? card.identity : null, signals: [] })) } }
    : activeBoard;

  async function run(action: () => Promise<unknown>, mode: "room" | "decision" | "signal" = "room") {
    if (mode !== "signal" && pending.current[mode]) return;
    if (mode !== "signal") pending.current[mode] = true;
    if (mode === "room") setBusy(true);
    setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível concluir a ação."); }
    finally {
      if (mode !== "signal") pending.current[mode] = false;
      if (mode === "room") setBusy(false);
    }
  }

  const enter = () => room && void run(() => changeLobby(room.code, "join", crypto.randomUUID()));
  const chooseTeam = (team: CodenamesTeam | null) => room && void run(async () => {
    await managementRequest(`/matches/${room.code}/board/team`, lobbyActionResultSchema, "POST",
      continuousTeamSchema.parse({ commandId: crypto.randomUUID(), team }));
  });
  const chooseMaster = (claim: boolean) => room && void run(() =>
    managementRequest(`/matches/${room.code}/board/master`, lobbyActionResultSchema, "POST",
      continuousMasterSchema.parse({ commandId: crypto.randomUUID(), claim })));
  const changeMasterSlots = (masterSlots: number) => room && void run(() =>
    managementRequest(`/matches/${room.code}/board/slots`, lobbyActionResultSchema, "POST",
      continuousMasterSlotsSchema.parse({ commandId: crypto.randomUUID(), expectedVersion: room.version, masterSlots })));
  const leave = () => room && void run(async () => {
    if (inRoom) await changeLobby(room.code, "leave", crypto.randomUUID());
    router.push(base, { scroll: false });
  });
  const start = (masterSlots: number, guessSeconds: number | null) => {
    if (!room) return;
    void run(() => managementRequest(`/matches/${room.code}/board`, lobbyActionResultSchema, "POST",
      continuousStartSchema.parse({ commandId: crypto.randomUUID(), expectedVersion: room.version, masterSlots, guessSeconds })));
  };
  const reset = () => room && void run(() => managementRequest(`/matches/${room.code}/board/reset`, lobbyActionResultSchema, "POST",
    matchAbandonSchema.parse({ commandId: crypto.randomUUID(), expectedVersion: room.version })));
  const play = async (action: GameAction) => {
    if (!activeBoard || !connected || !inRoom) return;
    const mode = action.type === "word-signal" ? "signal"
      : action.type === "word-guess" || action.type === "word-pass" ? "decision" : "room";
    await run(() => sendGameCommand(activeBoard.code, { commandId: crypto.randomUUID(), expectedVersion: activeBoard.version, action }), mode);
  };

  const leaveLabel = inRoom ? "Sair da sala" : "Voltar às salas";
  const exit = <Button size="icon" variant="secondary" aria-label={leaveLabel} title={leaveLabel}
    disabled={busy || (inRoom && !connected)} onClick={leave}><LogOut className="size-4" aria-hidden="true" /></Button>;
  const roomControls = room && <>
    <Button className="bg-quaternary" onClick={() => void run(() =>
      navigator.clipboard.writeText(new URL(gameUrl(game.slug, { code: room.code }), window.location.origin).href))}>
      <Copy className="size-4" aria-hidden="true" />Copiar link da sala
    </Button>
    {ownsRoom && board?.status === "playing" && <Button variant="secondary" className="justify-start"
      disabled={busy || !connected} onClick={reset}>Reiniciar partida</Button>}
    {ownsRoom && <Dialog open={closing} onOpenChange={setClosing}><DialogTrigger asChild><Button variant="secondary">Encerrar sala</Button></DialogTrigger>
      <DialogContent footer={<Button variant="destructive" disabled={busy || !connected} onClick={() => void run(async () => {
        await changeLobby(room.code, "close", crypto.randomUUID(), room.version);
        setClosing(false);
        router.push(base, { scroll: false });
      })}>Encerrar sala</Button>}><DialogTitle>Encerrar esta sala?</DialogTitle>
        <DialogDescription>O link da sala deixará de aceitar participantes. Os históricos ficarão disponíveis.</DialogDescription>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent></Dialog>}
  </>;
  const join = !inRoom && <Button disabled={busy || !connected} onClick={enter}>Entrar na sala</Button>;
  const previousSeats = new Map(board?.participants.map(person => [person.userId, person.seat]));
  const waitingTeams = Object.fromEntries(room?.participants.map(person => {
    const chosen = options?.teamChoices?.[person.userId];
    const seat = previousSeats.get(person.userId);
    const previous = seat === undefined ? null : settings?.players[seat]?.team ?? null;
    return [person.userId, chosen === undefined ? previous : chosen];
  }) ?? []);
  const waitingMasters = options?.masterChoices ?? [];
  const waitingSlots = options?.masterSlots ?? settings?.masterSlots ?? 1;
  const minimumSlots = Math.max(1, ...(["brand", "secondary"] as const).map(team =>
    waitingMasters.filter(user => waitingTeams[user] === team).length));
  const setup = (label: string) => <ContinuousBoardStart onStart={start} onSlotsChange={changeMasterSlots} label={label}
    masterSlots={waitingSlots} minimumSlots={minimumSlots} guessSeconds={settings?.guessSeconds} disabled={busy || !connected} />;
  const finished = view?.status === "finished";
  const waitingTeam = (team: CodenamesTeam) => room && <CodenamesTeamPanel team={team} members={room.participants}
    waitingTeams={waitingTeams} waitingMasters={waitingMasters} waitingSlots={waitingSlots} viewerId={userId ?? undefined}
    remaining={finished ? settings?.remaining[team] : undefined}
    chooseTeam={chooseTeam} chooseMaster={chooseMaster} busy={busy || !connected} />;
  const nextRoundSettings = finished && canStart && <Dialog open={configuringBoard === view.id}
    onOpenChange={open => setConfiguringBoard(open ? view.id : null)}>
    <DialogTrigger asChild><Button variant="secondary">Configurar próxima rodada</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Configurar próxima rodada</DialogTitle>
      <DialogDescription>Escolha o número de mestres e o tempo para palpites.</DialogDescription>
      {setup("Jogar novamente")}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
  const nextRound = finished && view ? {
    roster: waitingTeam,
    result: presentation.result(view),
    resultPaused: closing || configuringBoard === view.id,
    controls: <>
      {join}
      {replayAvailable && <Button variant="secondary" onClick={() => setReplayCode(view.code)}>Replay</Button>}
      {canStart && <Button className="bg-tertiary text-white" disabled={busy || !connected}
        onClick={() => start(waitingSlots, settings?.guessSeconds ?? null)}>Jogar novamente</Button>}
    </>,
  } : undefined;
  const notice = <>
    {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
    {userId && room && !connected && <p role="status" className="text-center text-xs text-muted">Reconectando…</p>}
  </>;
  return <div className="grid min-w-0 content-start gap-4">
    {!view && notice}
    {!sessionReady && <p role="status" className="text-sm text-muted">Carregando sessão…</p>}
    {sessionReady && !userId && <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <GameOverview game={game} definition={definition} development={room?.development ?? false} />
      <Button className="justify-self-start" onClick={openLogin}>Entrar na Croebet</Button>
    </div>}
    {userId && !room && <p role="status" className="text-sm text-muted">Conectando à sala…</p>}
    {userId && room && <>
      {view && replayCode === view.code ? <GameReplay key={replayCode} game={game} code={replayCode} room={view} onClose={() => setReplayCode(null)} />
        : view ? <MatchSpectatorsContext value={spectators}><CodenamesTable key={view.code} game={game} room={view} viewerId={userId}
          busy={busy || !connected} play={play} chooseTeam={chooseTeam} controls={<>{nextRoundSettings}{roomControls}</>}
          exit={<>
            {permissions.canManageSite && view.status === "playing" && <AdminMatchCancelButton compact gameId={game.id} match={view} />}
            {exit}
          </>} audio={audio} resultControl={join} nextRound={nextRound} notice={notice} /></MatchSpectatorsContext>
        : <GameTableLayout alwaysShowSidebars centerWidth="66rem" leftAside={waitingTeam("brand")} aside={waitingTeam("secondary")}>
          <div className="grid min-h-[40dvh] content-center justify-items-center gap-4">
            <h1 className="text-3xl font-semibold">{options?.name}</h1>
            {room.development ? <Badge>Dev</Badge> : room.beta ? <Badge>Beta</Badge> : null}
            <p role="status" className="text-center text-sm text-muted">Host deve iniciar a partida</p>
            {canStart && setup("Iniciar partida")}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {roomControls}{exit}
            </div>
          </div>
        </GameTableLayout>}
    </>}
  </div>;
}
