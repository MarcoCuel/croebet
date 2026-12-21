"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { gameSettingBadges, getGameDefinition, type GameRecord, type Lobby, type LobbyList } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { SeatOutline } from "@/features/games/seat-outline";
import { CroinIcon } from "@/components/shared/croin-icon";
import { useSession } from "@/features/auth/session-context";
import { GameCover } from "@/features/games/game-cover";
import { gameUrl } from "@/features/games/game-url";
import { changeLobby } from "@/features/games/match-api";
import { useRoomLive } from "@/features/games/use-room-live";
import { randomUUID } from "@/lib/uuid";

export function OpenMatches({ initialDirectory, games }: { initialDirectory: LobbyList | null; games: GameRecord[] }) {
  const router = useRouter();
  const { userId, sessionReady, openLogin } = useSession();
  const [directory, setDirectory] = useState(initialDirectory);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const pending = useRef<{ code: string; id: string } | null>(null);
  const loginTarget = useRef<Lobby | null>(null);
  const inFlight = useRef(false);
  const { connected } = useRoomLive(undefined, 0, sessionReady, () => {}, setDirectory,
    message => setError({ code: "", message }), () => {});

  const enter = useCallback(async (lobby: Lobby) => {
    if (inFlight.current) return;
    if (!userId) { loginTarget.current = lobby; openLogin(); return; }
    const game = games.find(item => (item.moduleId ?? item.slug) === lobby.game);
    if (!game) return;
    if (lobby.participants.some(person => person.userId === userId)) {
      router.push(gameUrl(game.slug, { code: lobby.code }));
      return;
    }
    inFlight.current = true;
    setBusy(lobby.code);
    setError(null);
    if (pending.current?.code !== lobby.code) pending.current = { code: lobby.code, id: randomUUID() };
    try {
      const room = await changeLobby(lobby.code, "join", pending.current.id);
      pending.current = null;
      router.push(gameUrl(game.slug, { code: room.code }));
    } catch (cause) {
      setError({ code: lobby.code, message: cause instanceof Error ? cause.message : "Não foi possível entrar na sala." });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  }, [games, openLogin, router, userId]);

  useEffect(() => {
    if (!userId || !connected || !loginTarget.current) return;
    const target = loginTarget.current;
    loginTarget.current = null;
    // The join command revalidates the chosen room after authentication.
    void enter(target);
  }, [userId, connected, enter]);

  const rooms = [...new Map([
    ...(directory?.items ?? []), ...(directory?.joined ?? []), ...(directory?.ownedLobbies ?? []),
    ...(directory?.owned ? [directory.owned] : []),
  ].map(room => [room.code, room])).values()].filter(room => {
    const definition = getGameDefinition(room.game);
    return !room.development && definition?.developmentOnly === false && !definition.continuous &&
      games.some(game => (game.moduleId ?? game.slug) === room.game) &&
      (room.participants.length < room.capacity || room.participants.some(person => person.userId === userId));
  });

  if (rooms.length === 0) return null;

  return <section className="mt-4" aria-labelledby="open-matches-title">
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id="open-matches-title" className="text-2xl font-medium tracking-tight">Partidas abertas</h2>
      {rooms.length > 2 && <Button variant="ghost" onClick={() => setExpanded(value => !value)} aria-expanded={expanded}>{expanded ? "Mostrar menos" : "Ver todas"}</Button>}
    </div>
    {error && <p role="alert" className="mb-3 text-sm text-destructive">{error.message}</p>}
    <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {(expanded ? rooms : rooms.slice(0, 2)).map(room => {
          const game = games.find(item => (item.moduleId ?? item.slug) === room.game)!;
          const joined = room.participants.some(person => person.userId === userId);
          const badges = gameSettingBadges(getGameDefinition(room.game)!, room.options);
          return <li key={room.code} className="min-w-0" aria-label={`Sala de ${game.name}`}>
            <Card className="flex h-full min-w-0 items-center gap-4 overflow-x-auto p-2">
              <div className="flex shrink-0 items-center gap-4">
                <GameCover imageUrl={game.imageUrl} name={game.name} className="size-14 shrink-0 rounded-xl" />
                <div className="flex shrink-0 items-center gap-2">
                  <p className="max-w-24 truncate text-base font-semibold" title={game.name}>{game.name}</p>
                  {room.beta && <Badge>Beta</Badge>}
                  {badges.map(badge => <Badge key={badge.label} variant={badge.variant}>{badge.label}</Badge>)}
                  {room.entryAmount > 0 && <span className="flex items-center gap-2 text-sm font-medium text-muted tabular-nums" title={`Entrada: ${room.entryAmount.toLocaleString("pt-BR")} Croins`}>
                    <span aria-hidden="true"><CroinIcon /></span>
                    <span className="sr-only">Entrada em Croins: </span>{room.entryAmount.toLocaleString("pt-BR")}
                  </span>}
                </div>
              </div>
              <ul className="flex min-w-8 flex-1 items-center gap-1.5 overflow-x-auto py-1" aria-label="Vagas do lobby">
                {Array.from({ length: room.capacity }, (_, seat) => {
                  const person = room.participants.find(participant => participant.seat === seat);
                  return <li key={seat} className="relative shrink-0" aria-label={`${person ? person.displayName || person.username : "Disponível"}, vaga ${seat + 1}`}>
                    {person ? <ProfileAvatar profile={{ ...person, name: person.displayName || person.username }} className="size-10" /> :
                      <span className="relative flex size-10 items-center justify-center rounded-full">
                        <SeatOutline /><UserRound className="size-4 text-muted" aria-hidden="true" />
                      </span>}
                  </li>;
                })}
              </ul>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-sm text-muted tabular-nums" aria-label={`${room.participants.length} de ${room.capacity} lugares ocupados`}>{room.participants.length} / {room.capacity}</span>
                <Button variant={joined ? "secondary" : "default"} className={joined ? undefined : "bg-tertiary text-white"} disabled={!!busy || !sessionReady || !connected} onClick={() => void enter(room)}>
                  {busy === room.code ? "Entrando…" : joined ? "Voltar à sala" : room.entryAmount ? `Entrar · ${room.entryAmount.toLocaleString("pt-BR")} Croins` : "Entrar"}
                </Button>
              </div>
            </Card>
          </li>;
        })}
      </ul>
    {directory && rooms.length > 0 && !connected && <p role="status" className="mt-2 text-sm text-muted">Reconectando às salas…</p>}
  </section>;
}
