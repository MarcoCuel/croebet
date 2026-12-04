"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Copy, LogOut } from "lucide-react";
import { continuousStartSchema, codenamesOptionsSchema, gameDefinitions, lobbyActionResultSchema,
  type GameAction, type GameRecord, type GameRoomSync } from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { managementRequest } from "@/features/admin/management-api";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ContinuousBoardStart } from "../continuous-board-start";
import { GameOverview } from "../lobby-aside";
import { GameReplay } from "../game-replay";
import { MatchResult } from "../match-result";
import { changeLobby, sendGameCommand } from "../match-api";
import { useRoomLive } from "../use-room-live";
import { useGameAudio } from "../use-game-audio";
import { gameUrl } from "../game-url";
import { presentation } from "./module";
import { WordBank } from "./word-bank";

const definition = gameDefinitions.codenames;
const ignoreDirectory = () => {};
const nameOfRoom = (options: unknown) => codenamesOptionsSchema.parse(options).name;
const profile = (person: { username: string; displayName: string; avatarUrl: string | null }) =>
  ({ username: person.username, name: person.displayName || person.username, avatarUrl: person.avatarUrl });

export function CodenamesWords() {
  const { userId, sessionReady, openLogin } = useSession();
  if (!sessionReady) return <p role="status" className="text-sm text-muted">Carregando sessão…</p>;
  return userId ? <WordBank /> : <Button onClick={openLogin}>Entrar na Croebet</Button>;
}

export function CodenamesRoom({ game, code }: { game: GameRecord; code: string }) {
  const { userId, sessionReady, openLogin } = useSession();
  const router = useRouter();
  const base = gameUrl(game.slug);
  const [snapshot, setSnapshot] = useState<{ user: string; data: GameRoomSync } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [replayCode, setReplayCode] = useState<string | null>(null);
  const pending = useRef(false);
  const connected = useRoomLive(code, snapshot?.data.room.version ?? 0, !!userId,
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
  const ownsRoom = room?.hostId === userId;
  const inRoom = room?.participants.some(person => person.userId === userId) ?? false;
  const board = sync?.board;
  const activeBoard = board && "masterSlots" in board.state && board.status !== "abandoned" ? board : null;
  const audio = useGameAudio("game", "codenames");
  const replayAvailable = activeBoard?.participants.some(person => person.userId === userId);
  const view = activeBoard && !connected && "masterSlots" in activeBoard.state && activeBoard.status === "playing"
    ? { ...activeBoard, state: { ...activeBoard.state, viewer: null,
      cards: activeBoard.state.cards.map(card => ({ ...card, identity: card.revealed ? card.identity : null, signals: [] })) } }
    : activeBoard;

  async function run(action: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível concluir a ação."); }
    finally { pending.current = false; setBusy(false); }
  }

  const enter = () => room && void run(() => changeLobby(room.code, "join", crypto.randomUUID()));
  const leave = () => room && void run(async () => {
    if (inRoom) await changeLobby(room.code, "leave", crypto.randomUUID());
    router.push(base, { scroll: false });
  });
  const start = (masterSlots: number) => {
    if (!room) return;
    void run(() => managementRequest(`/matches/${room.code}/board`, lobbyActionResultSchema, "POST",
      continuousStartSchema.parse({ commandId: crypto.randomUUID(), expectedVersion: room.version, masterSlots })));
  };
  const play = async (action: GameAction) => {
    if (!activeBoard || !connected || !inRoom) return;
    await run(() => sendGameCommand(activeBoard.code, { commandId: crypto.randomUUID(), expectedVersion: activeBoard.version, action }));
  };

  const leaveLabel = inRoom ? "Sair da sala" : "Voltar às salas";
  const exit = <Button size="icon" variant="ghost" aria-label={leaveLabel} title={leaveLabel}
    disabled={busy || (inRoom && !connected)} onClick={leave}><LogOut className="size-4" aria-hidden="true" /></Button>;
  const roomControls = room && <>
    <Button size="sm" variant="ghost" className="justify-start" onClick={() => void run(() =>
      navigator.clipboard.writeText(new URL(gameUrl(game.slug, { code: room.code }), window.location.origin).href))}>
      <Copy className="size-4" aria-hidden="true" />Copiar link da sala
    </Button>
    {ownsRoom && <Dialog open={closing} onOpenChange={setClosing}><DialogTrigger asChild><Button size="sm" variant="outline">Encerrar sala</Button></DialogTrigger>
      <DialogContent footer={<Button size="sm" variant="destructive" disabled={busy || !connected} onClick={() => void run(async () => {
        await changeLobby(room.code, "close", crypto.randomUUID(), room.version);
        setClosing(false);
        router.push(base, { scroll: false });
      })}>Encerrar sala</Button>}><DialogTitle>Encerrar esta sala?</DialogTitle>
        <DialogDescription>O link da sala deixará de aceitar participantes. Os históricos ficarão disponíveis.</DialogDescription>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </DialogContent></Dialog>}
  </>;
  const roomActions = room && <>
    {inRoom && ownsRoom && board?.status !== "playing" && <ContinuousBoardStart compact onStart={start}
      label={board ? "Novo tabuleiro" : "Iniciar tabuleiro"} disabled={busy || !connected} />}
    {!inRoom && <Button size="sm" disabled={busy || !connected} onClick={enter}>Entrar na sala</Button>}
  </>;

  const Table = presentation.Table;
  return <div className="grid min-w-0 content-start gap-4">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!sessionReady && <p role="status" className="text-sm text-muted">Carregando sessão…</p>}
    {sessionReady && !userId && <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <GameOverview game={game} definition={definition} development />
      <Button className="justify-self-start" onClick={openLogin}>Entrar na Croebet</Button>
    </div>}
    {userId && !room && <p role="status" className="text-sm text-muted">Conectando à sala…</p>}
    {userId && room && <>
      {view && replayCode === view.code ? <GameReplay key={replayCode} game={game} code={replayCode} room={view} onClose={() => setReplayCode(null)} />
        : view ? <Table key={view.code} game={game} room={view} viewerId={userId}
          busy={busy || !connected} play={play} controls={roomControls} exit={exit} audio={audio}
          resultControl={<>{view.status === "finished" && <MatchResult room={view} result={presentation.result(view)} continuous onReplay={replayAvailable ? () => setReplayCode(view.code) : undefined} />}{roomActions}</>} />
        : <div className="grid min-h-[30dvh] content-center justify-items-center gap-3 text-center">
          <div className="flex flex-wrap justify-center gap-2">{room.participants.map(person =>
            <span key={person.userId} title={profile(person).name}><ProfileAvatar profile={profile(person)} className="size-9" /></span>)}</div>
          <h1 className="font-semibold">{nameOfRoom(room.options)}</h1>
          <p className="text-sm text-muted">Aguardando o host abrir um tabuleiro.</p>
          <div className="flex flex-wrap items-center justify-center gap-2">{roomActions}{roomControls}{exit}</div>
        </div>}
      {!connected && <p role="status" className="text-center text-xs text-muted">Reconectando…</p>}
    </>}
  </div>;
}
