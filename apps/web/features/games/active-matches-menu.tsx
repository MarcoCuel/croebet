"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Bot, ChevronRight, PlayingCardsFan } from "lucide-react";
import { toast } from "sonner";
import { getGameDefinition, lobbyClosedNoticeSchema, personalMatchesSchema, type PersonalMatches } from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { Button } from "@/components/ui/button";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { realtimeSocket, retainRealtimeSocket } from "@/lib/realtime";
import { GameCover } from "./game-cover";
import { useGameLinks } from "./game-links";
import { gameUrl } from "./game-url";
import { useLobbyExpiration } from "./lobby-expiration";
import { useGameAudio } from "./use-game-audio";
import { notifyTurn } from "./game-notifications";

type Item = PersonalMatches["items"][number];
const destination = (item: Item) => gameUrl(item.game, { code: item.code });
const toastId = (code: string) => `match-turn:${code}`;

export function ActiveMatchesMenu() {
  const { userId } = useSession();
  const games = useGameLinks();
  const getGameCoverUrl = (gameId: Item["game"]) =>
    games.find(game => (game.moduleId ?? game.slug) === gameId)?.imageUrl ?? null;
  const getTurnAlertCoverUrl = useEffectEvent(getGameCoverUrl);
  const { play } = useGameAudio("notifications");
  const pathname = usePathname();
  const search = useSearchParams();
  const currentCode = pathname.startsWith("/jogos/") ? search.get("partida") : null;
  const location = useRef(currentCode);
  useEffect(() => { location.current = currentCode; if (currentCode) toast.dismiss(toastId(currentCode)); }, [currentCode]);
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<{ userId: string; items: Item[] } | null>(null);

  useEffect(() => {
    if (!userId) return;
    const socket = realtimeSocket();
    const turns = new Map<string, string | null>();
    function receive(value: unknown) {
      const result = personalMatchesSchema.safeParse(value);
      if (!result.success) return;
      const items = result.data.items;
      setConfirmed({ userId: userId!, items });
      for (const code of turns.keys()) if (!items.some(item => item.code === code && item.yourTurn)) {
        toast.dismiss(toastId(code)); turns.delete(code);
      }
      for (const item of items) {
        const key = item.yourTurn ? item.turnKey : null;
        if (key && turns.get(item.code) !== key) {
          const sameGame = items.some(other => other.code !== item.code && other.game === item.game && other.status === "playing");
          const title = sameGame ? `${item.gameName} #${item.code.slice(-6)}` : item.gameName;
          if (location.current !== item.code) {
            toast(<Link href={destination(item)} prefetch={false} onClick={() => toast.dismiss(toastId(item.code))} className="flex w-full items-center gap-3 text-sm font-medium">
              <GameCover
                imageUrl={getTurnAlertCoverUrl(item.game)}
                name={item.gameName}
                alt=""
                className="size-8 shrink-0 rounded-md"
                iconClassName="size-4"
              />
              Sua vez em {title}
            </Link>, { id: toastId(item.code), duration: 6000, closeButton: true });
          }
          // Flip 7 announces the turn itself; other games rely on this global alert.
          if (location.current !== item.code || !getGameDefinition(item.game)?.media.turn) {
            play("turn");
            notifyTurn(title, item.code, destination(item));
          }
        }
        turns.set(item.code, key);
      }
    }
    function receiveLobbyClosed(value: unknown) {
      const notice = lobbyClosedNoticeSchema.safeParse(value);
      if (!notice.success) return;
      const { code, reason } = notice.data;
      const message = reason === "host-closed" ? "O host encerrou a sala."
        : reason === "no-eligible-host" ? "A sala foi encerrada porque ninguém podia assumir como host."
        : "A sala foi encerrada após a correção de lobbies duplicados.";
      toast.info(message, { id: `lobby-closed:${code}`, closeButton: true });
    }

    socket.on("personal-matches", receive).on("lobby-closed", receiveLobbyClosed);
    const release = retainRealtimeSocket(userId);
    return () => {
      socket.off("personal-matches", receive).off("lobby-closed", receiveLobbyClosed);
      for (const code of turns.keys()) toast.dismiss(toastId(code));
      release();
    };
  }, [userId, play]);

  const items = confirmed?.userId === userId ? confirmed.items : [];
  useLobbyExpiration(items);
  if (!items.length) return null;
  const icon = <><PlayingCardsFan className="size-5" aria-hidden="true" />{items.some(item => item.yourTurn) && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-tertiary" />}</>;
  if (items.length === 1) return <Button asChild variant="default" size="icon" className="relative bg-quaternary">
    <Link href={destination(items[0])} prefetch={false} aria-label={`Voltar à partida de ${items[0].gameName}`}>{icon}</Link>
  </Button>;
  return <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
    <DropdownMenuTrigger asChild><Button variant="default" size="icon" className="relative bg-quaternary" aria-label={`Minhas partidas (${items.length})`}>{icon}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-80 space-y-1 p-2 max-h-[min(32rem,70dvh)] overflow-y-auto">
      {items.map(item => <div key={item.code} className="rounded-lg bg-contrast/4 p-2">
      <DropdownMenuItem asChild>
        <Link href={destination(item)} prefetch={false} aria-current={currentCode === item.code ? "page" : undefined} className="gap-3">
          <GameCover
            imageUrl={getGameCoverUrl(item.game)}
            name={item.gameName}
            alt=""
            className="size-10 shrink-0 rounded-md"
            iconClassName="size-5"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-medium">{item.gameName}</span>{item.development && <span className="rounded bg-contrast/6 px-1.5 py-0.5 text-[0.625rem] text-muted">Dev</span>}</span>
            <span className={item.yourTurn ? "flex items-center gap-2 text-xs font-medium text-brand" : "text-xs text-muted"}>{item.yourTurn && <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />}{item.yourTurn ? "Sua vez" : item.status === "lobby" ? "No lobby" : "Em andamento"}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
        </Link>
      </DropdownMenuItem>
      {item.participants.length > 0 && <div className="flex flex-wrap gap-1 px-2 pb-1 pt-2">
        {item.participants.map(person => {
          const name = person.displayName || person.username;
          const profile = { ...person, name, username: person.bot ? undefined : person.username };
          return person.bot ? <span key={person.seat} className="grid size-8 place-items-center rounded-full bg-contrast/10" title={name}>
            <Bot className="size-4" aria-label={name} />
          </span> : <DropdownMenuItem key={person.seat} asChild className="rounded-full border-0 p-0">
            <ProfileLink profile={profile} aria-label={name} onNavigate={() => setOpen(false)}>
              <ProfileAvatar profile={profile} className="size-8 border-2 border-surface" />
            </ProfileLink>
          </DropdownMenuItem>;
        })}
      </div>}
    </div>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
