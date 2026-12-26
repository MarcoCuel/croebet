"use client";

import { SeatOutline } from "./seat-outline";
import { gameUrl } from "./game-url";
import { MatchExitControl } from "./match-cancellation";
import { managementRequest } from "@/features/admin/management-api";
import { randomUUID } from "@/lib/uuid";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Bot, Clock3, Edit, Eye, Play, Plus, UserRound, UsersRound } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  botDifficultyLabels,
  getGameDefinition,
  gameIdSchema,
  gameOptionsSchema,
  gameSettingBadges,
  commandResultSchema,
  dixitMinimumCards,
} from "@croebet/shared";
import type {
  GameRecord,
  CreateMatch,
  Lobby,
  LobbyList,
  MatchParticipant,
  GameRoomSync,
  UpdateLobby,
} from "@croebet/shared";
import { useSession } from "@/features/auth/session-context";
import { CroinIcon } from "@/components/shared/croin-icon";
import { ProfileAvatar, ProfileLink } from "@/features/profile/profile-link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatBalance } from "@/features/wallet/wallet";
import { cn } from "@/lib/utils";
import {
  createServerMatch,
  changeLobby,
  updateServerLobby,
  confirmServerEntry,
} from "./match-api";
import { useRoomLive } from "./use-room-live";
import { CasualSeatDialog } from "./casual-seat-dialog";
import { InvitePlayers } from "./invite-players";
import { KickPlayer } from "./kick-player";
import { LobbyAside } from "./lobby-aside";
import { LobbyCreateDialog } from "./lobby-create";
import { useGameLinks } from "./game-links";
import { playerName, playerProfile } from "./player-name";
import {
  defaultGamePreferences,
  readGamePreferences,
  saveGamePreferences,
  type GamePreferences,
} from "./setup-storage";
import { GameRanking, type GameRankings } from "./game-ranking";

type LobbyInitial = {
  lobby: Lobby | null;
  directory: LobbyList;
  items: import("@croebet/shared").MatchSummary[];
  error: string;
  revision?: string;
  match?: unknown;
  unavailable?: boolean;
};

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

const columnHeight =
  "[--column-height:calc(100dvh_-_var(--header-height)_-1rem)]";

type RoomCardStatus = "own" | "joined" | "open" | "full" | "active";

const roomCardStatuses: Record<RoomCardStatus, { label: string; className: string }> = {
  own: { label: "Sua sala", className: "text-brand bg-current/12" },
  joined: { label: "", className: "text-muted" },
  open: { label: "", className: "text-tertiary" },
  full: { label: "", className: "text-muted" },
  active: { label: "Em andamento", className: "text-secondary bg-current/12" },
};

function RoomCard({
  title,
  titleText,
  status,
  edit,
  settings,
  entryAmount,
  seats,
  seatsLabel,
  count,
  description,
  actions,
}: {
  title: ReactNode;
  titleText: string;
  status: RoomCardStatus;
  edit?: ReactNode;
  settings: ReactNode;
  entryAmount: number;
  seats: ReactNode;
  seatsLabel: string;
  count: ReactNode;
  description?: ReactNode;
  actions: ReactNode;
}) {
  const state = roomCardStatuses[status];

  return (
    <Card className="relative isolate flex h-full min-w-0 flex-col gap-2 p-4">
      <div className="flex min-h-7 min-w-0 items-center gap-2">
        <p className="min-w-0 truncate text-base font-semibold" title={titleText}>
          {title}
        </p>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {settings}
        </div>
        {entryAmount > 0 && (
          <span
            className="flex shrink-0 items-center gap-2 text-sm font-medium text-muted tabular-nums"
            title={`Entrada: ${formatBalance.format(entryAmount)} Croins`}
          >
            <span aria-hidden="true"><CroinIcon /></span>
            <span className="sr-only">Entrada em Croins: </span>
            {formatBalance.format(entryAmount)}
          </span>
        )}

        {state.label && (
          <Badge variant="secondary" className={cn("flex shrink-0 items-center gap-2 ml-auto", state.className)}>
            {status === "active" && (
              <span className="size-2 rounded-full bg-current" aria-hidden="true" />
            )}
            {state.label}
          </Badge>
        )}
        {edit}
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 pt-4 pb-2">
        <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-3" aria-label={seatsLabel}>
          {seats}
        </ul>
        <span className="flex shrink-0 items-center gap-2 text-sm text-muted tabular-nums">
          {status === "active" && <UsersRound className="size-4" aria-hidden="true" />}
          {count}
        </span>
      </div>

      <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {description && (
          <p className="flex min-w-0 flex-1 basis-28 items-center gap-2 text-sm leading-snug text-muted px-3">
            {status !== "active" && <Clock3 className="size-4 shrink-0" aria-hidden="true" />}
            <span>{description}</span>
          </p>
        )}
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      </div>
    </Card>
  );
}


export function LobbyScreen({
  initial,
  rules,
  onStarted,
  game,
  development = false,
  onTestOpen,
  onTestStarted,
  rankings, navigation, secondaryContent,
}: {
  development?: boolean;
  onTestOpen?: (lobby: Lobby) => void;
  onTestStarted?: (code: string) => void;
  initial: LobbyInitial;
  game: GameRecord;
  onStarted?: (sync: GameRoomSync) => void;
  rules?: (options: Lobby["options"]) => ReactNode;
  rankings?: GameRankings;
  navigation?: ReactNode;
  secondaryContent?: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const {
    permissions,
    sessionReady,
    userId,
    username,
    displayName,
    openLogin,
    economy,
  } = useSession();

  const gameId = game.moduleId ?? game.slug;
  const games = useGameLinks();
  const continuous = getGameDefinition(gameId)?.continuous === true;

  const scopeDirectory = (next: LobbyList): LobbyList => {
    const ownedLobbies = next.ownedLobbies ?? (next.owned ? [next.owned] : []);
    return {
      ...next,
      ownedLobbies,
      owned: continuous ? null : ownedLobbies.find(lobby => lobby.game === gameId) ?? null,
      active: next.active?.game === gameId ? next.active : null,
    };
  };

  const [room, setRoom] = useState<Lobby | null>(
    !continuous && initial.lobby?.game === gameId ? initial.lobby : null
  );

  const [directory, setDirectory] = useState<LobbyList>(() =>
    scopeDirectory(initial.directory)
  );

  const [matches, setMatches] = useState(initial.items);

  const definition = getGameDefinition(gameId)!;
  const dixitLimit = gameId === "dixit" ? directory.dixitPlayerLimit : undefined;

  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot
  );

  const storedPreferences = useMemo(
    () => hydrated && userId ? readGamePreferences(gameId, userId) : defaultGamePreferences(definition),
    [hydrated, gameId, userId, definition]
  );
  const [draft, setDraft] = useState<{ userId: string; gameId: string; preferences: GamePreferences }>();
  const preferences = draft?.userId === userId && draft?.gameId === gameId ? draft.preferences : storedPreferences;
  const { options, entry: entryAmount } = preferences;
  const newCasual = !development && preferences.casual;
  const capacity = Math.min(
    newCasual ? definition.maxPlayers(options) : preferences.count,
    Math.max(definition.minPlayers, dixitLimit ?? Infinity)
  );

  const [bots, setBots] = useState(0);
  const [onlyBots, setOnlyBots] = useState(false);
  const configuredBots = Math.min(bots, capacity - (onlyBots ? 0 : 1));

  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<"create" | "edit" | null>(null);
  const [editCode, setEditCode] = useState<string | null>(null);
  const [inviteProfiles,setInviteProfiles] = useState(true);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [seatEditor, setSeatEditor] = useState<{ code: string; player: MatchParticipant } | null>(null);
  const [closeCode, setCloseCode] = useState<string | null>(null);
  const [error, setError] = useState(initial.error);

  const pendingCreate = useRef<CreateMatch | null>(null);
  const pendingUpdate = useRef<UpdateLobby | null>(null);

  const pending = useRef<{
    key: string;
    id: string;
    version?: number;
  } | null>(null);

  const navigating = useRef(false);
  const refreshed = useRef<string | null>(null);
  const leaving = useRef(false);

  const visit = (code: string | null) => {
    if (!code) navigating.current = false;

    window.history.replaceState(
      null,
      "",
      gameUrl(game.slug, {
        code,
        development: !continuous && development && permissions.canTestGames,
      })
    );
  };

  const openMatch = (code: string) => {
    navigating.current = true;

    if (new URLSearchParams(window.location.search).get("partida") === code) {
      if (refreshed.current !== code) {
        refreshed.current = code;
        router.refresh();
      }
    } else {
      router.push(
        gameUrl(game.slug, {
          code,
          development: !continuous && development && permissions.canTestGames,
        }),
        { scroll: false }
      );
    }
  };

  function acceptLobby(next: Lobby) {
    setRoom((current) =>
      current?.code === next.code && current.version > next.version
        ? current
        : next
    );

    onTestOpen?.(next);
  }

  function removeLobby(code: string, remaining?: Lobby) {
    setRoom((current) => current?.code === code ? null : current);
    const keep = (lobby: Lobby) => lobby.code !== code || (!!remaining && lobby.version > remaining.version);
    setDirectory((current) => ({
      ...current,
      owned: current.owned && keep(current.owned) ? current.owned : null,
      ownedLobbies: current.ownedLobbies?.filter(keep),
      joined: current.joined.filter(keep),
      items: remaining && !remaining.development
        ? current.items.map((lobby) => lobby.code === code && lobby.version < remaining.version ? remaining : lobby)
        : current.items.filter(keep),
      testLobbies: current.testLobbies?.filter(keep),
      continuousRooms: current.continuousRooms?.flatMap(item =>
        item.room.code !== code ? [item] : remaining ? [{ ...item, room: remaining }] : []),
    }));
    if (room?.code === code) visit(null);
  }

  function accept(next: GameRoomSync) {
    if (leaving.current || navigating.current) return;

    if (next.room.status === "lobby") {
      if (
        room?.participants.some((person) => person.userId === userId) &&
        !next.room.participants.some((person) => person.userId === userId)
      ) {
        setRoom(null);
        visit(null);
        return;
      }

      acceptLobby(next.room);
      return;
    }

    if (development) {
      onTestStarted?.(next.room.code);
      return;
    }

    navigating.current = true;

    if (next.room.status === "abandoned") {
      removeLobby(next.room.code);
      return;
    }

    onStarted?.(next);
    openMatch(next.room.code);
  }

  function acceptDirectory(next: LobbyList) {
    next = scopeDirectory(next);

    setDirectory(next);
  }

  useEffect(() => {
    if (
      !development &&
      directory.owned &&
      !room &&
      !leaving.current &&
      !navigating.current &&
      !searchParams.get("partida")
    ) {
      acceptLobby(directory.owned);
      visit(directory.owned.code);
    }
  });

  const { connected } = useRoomLive(
    room?.code,
    room?.version ?? 0,
    !secondaryContent,
    accept,
    acceptDirectory,
    (message, roomClosed) => {
      if (leaving.current || navigating.current) return;

      setError(message);

      if (room && roomClosed) removeLobby(room.code);
    },
    development ? () => {} : setMatches,
    () => setError("")
  );

  const host = !!userId && room?.hostId === userId;

  const member = !!room?.participants.some(
    (person) => person.userId === userId
  );

  const settings = gameOptionsSchema.parse(
    getGameDefinition(gameId)!.options.parse(room?.options ?? options)
  );

  const newSettings = gameOptionsSchema.parse(
    definition.options.parse(options)
  );

  const lobbiesByCode = new Map<string, Lobby>();
  const continuousRooms = new Map(directory.continuousRooms?.filter(item => item.room.development === development).map(item => [item.room.code, item]));
  const lobbyCandidates = continuous
    ? [...continuousRooms.values()].map(item => item.room)
    : development
    ? [...(directory.testLobbies ?? [])]
    : [...directory.items, ...directory.joined, ...(directory.ownedLobbies ?? [])];

  if (room?.status === "lobby") lobbyCandidates.push(room);

  for (const lobby of lobbyCandidates) {
    if (lobby.game !== gameId || lobby.status !== "lobby") continue;
    const current = lobbiesByCode.get(lobby.code);
    if (!current || current.version <= lobby.version) {
      lobbiesByCode.set(lobby.code, lobby);
    }
  }

  const runningCodes = new Set(
    (development ? directory.testMatches ?? [] : matches)
      .filter((match) => match.game === gameId)
      .map((match) => match.code)
  );

  for (const code of runningCodes) lobbiesByCode.delete(code);

  const openRooms = [...lobbiesByCode.values()];
  const editableRoom = userId
    ? openRooms.find((lobby) => lobby.hostId === userId && lobby.development === development) ?? null
    : null;

  const ownedLobby = !development && userId
    ? editableRoom ?? directory.ownedLobbies?.find(
      lobby => lobby.hostId === userId && lobby.game !== gameId
    )
    : undefined;
  const inviteLobby = inviteCode ? lobbiesByCode.get(inviteCode) : undefined;
  const editingSeatLobby = seatEditor ? lobbiesByCode.get(seatEditor.code) : undefined;
  const closingRoom = closeCode ? lobbiesByCode.get(closeCode) : undefined;

  const testMatches = development
    ? [...new Map(
        (directory.testMatches ?? [])
          .filter((match) => match.game === gameId && !lobbiesByCode.has(match.code))
          .map((match) => [match.code, match])
      ).values()]
    : [];

  const listedRooms = [
    ...(editableRoom ? [editableRoom] : []),
    ...openRooms.filter((lobby) => lobby.code !== editableRoom?.code),
    ...testMatches,
  ];

  const roomCodes = new Set(listedRooms.map((lobby) => lobby.code));
  const listedMatches = [...new Map(
    matches
      .filter((match) => match.game === gameId && !roomCodes.has(match.code))
      .map((match) => [match.code, match])
  ).values()].sort((a, b) => {
    if (!userId) return 0;
    return Number(b.controllerIds.includes(userId)) - Number(a.controllerIds.includes(userId));
  });

  function rememberPreferences(next: GamePreferences) {
    if (!userId) return;
    setDraft({ userId, gameId, preferences: next });
    try {
      saveGamePreferences(gameId, userId, next);
    } catch {
      // The current draft remains available when browser storage is blocked.
    }
  }

  async function configure(
    nextOptions: Lobby["options"],
    nextCapacity: number,
    nextEntry: number,
    choice: Partial<Lobby["options"] & { count: number }> = {}
  ) {
    const editRoom = editCode
      ? listedRooms.find(
          (lobby): lobby is Lobby =>
            lobby.status === "lobby" && lobby.code === editCode
        ) ?? null
      : null;

    if (!editRoom || busy || !connected) return;

    setBusy(true);
    setError("");

    const payload = {
      capacity: nextCapacity,
      options: nextOptions,
      entryAmount: nextEntry,
      expectedVersion: editRoom.version,
    };

    if (
      !pendingUpdate.current ||
      JSON.stringify({
        ...pendingUpdate.current,
        commandId: undefined,
      }) !== JSON.stringify(payload)
    ) {
      pendingUpdate.current = {
        ...payload,
        commandId: randomUUID(),
      };
    }

    try {
      const response = await updateServerLobby(
        editRoom.code,
        pendingUpdate.current
      );

      pendingUpdate.current = null;

      if (response.status === "lobby") {
        acceptLobby(response);
        if (Object.keys(choice).length || nextEntry !== editRoom.entryAmount) {
          const { count, ...changed } = choice;
          const preferred = definition.options.safeParse({ ...options, ...changed });
          const preferredOptions = preferred.success ? gameOptionsSchema.parse(preferred.data) : nextOptions;
          rememberPreferences({
            ...preferences,
            options: preferredOptions,
            count: Math.min(editRoom.casual ? preferences.count : count ?? preferences.count, definition.maxPlayers(preferredOptions)),
            entry: nextEntry !== editRoom.entryAmount ? nextEntry : entryAmount,
          });
        }
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível alterar a sala."
      );
    } finally {
      setBusy(false);
    }
  }

  function configureNew(
    nextOptions: Lobby["options"],
    nextCapacity: number,
    nextEntry: number,
  ) {
    setBots(n => Math.min(n, nextCapacity - (onlyBots ? 0 : 1)));
    rememberPreferences({
      ...preferences,
      options: nextOptions,
      count: newCasual ? Math.min(preferences.count, definition.maxPlayers(nextOptions)) : nextCapacity,
      entry: nextEntry,
    });
  }

  async function confirmEntry(lobby: Lobby) {
    if (busy || !lobby.entryAmount) return;

    setBusy(true);
    setError("");

    try {
      const response = await confirmServerEntry(lobby.code, {
        commandId: randomUUID(),
        expectedVersion: lobby.version,
        entryAmount: lobby.entryAmount,
      });

      if (response.status === "lobby") {
        acceptLobby(response);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível confirmar a entrada."
      );
    } finally {
      setBusy(false);
    }
  }

  async function act(
    lobby: Lobby,
    action: "join" | "leave" | "start" | "close"
  ) {
    if (busy) return;

    if (!userId) {
      if (action === "join") {
        acceptLobby(lobby);
        visit(lobby.code);
      }

      openLogin();
      return;
    }

    setBusy(true);
    setError("");

    const exiting = action === "leave" || action === "close";
    leaving.current = exiting;

    const key = lobby.code + ":" + action;

    const version = action === "start" || action === "close" ? lobby.version : undefined;
    if (pending.current?.key !== key || pending.current.version !== version) {
      pending.current = {
        key,
        id: randomUUID(),
        version,
      };
    }

    try {
      const response = await changeLobby(
        lobby.code,
        action,
        pending.current.id,
        pending.current.version
      );

      pending.current = null;

      if (development && action === "start") {
        onTestStarted?.(lobby.code);
        return;
      }

      if (exiting) {
        removeLobby(lobby.code, response.status === "lobby" ? response : undefined);
        if (action === "close") setCloseCode(null);
        leaving.current = false;
      } else if (response.status === "lobby") {
        acceptLobby(response);

        if (action === "join") {
          if (continuous) openMatch(response.code);
          else visit(response.code);
        }
      }

      if (
        action === "start" &&
        !development &&
        (response.status === "started" || response.status === "playing" || response.status === "finished") &&
        room?.code !== lobby.code
      ) {
        openMatch(lobby.code);
      }
    } catch (e) {
      leaving.current = false;

      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível atualizar a sala."
      );
    } finally {
      setBusy(false);
    }
  }

  const autoJoin = useRef("");

  useEffect(() => {
    const code = searchParams.get("partida");

    if (
      !userId ||
      !connected ||
      !room ||
      room.code !== code ||
      member ||
      (host && room.onlyBots) ||
      busy ||
      leaving.current
    ) {
      return;
    }

    const key = userId + ":" + code;

    if (autoJoin.current === key) return;

    autoJoin.current = key;

    void act(room, "join");
  });

  async function cancelTest(code: string) {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const current = await managementRequest(
        `/matches/${code}`,
        {
          parse: (v: unknown) => v as { version: number },
        }
      );

      await managementRequest(
        `/matches/${code}/end-test`,
        commandResultSchema,
        "POST",
        {
          commandId: randomUUID(),
          expectedVersion: current.version,
        }
      );

      if (room?.code === code) {
        setRoom(null);
        visit(null);
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível cancelar a partida."
      );

      throw e;
    } finally {
      setBusy(false);
    }
  }

  function returnToLobby(lobby: Lobby) {
    setSetup(null);
    if (lobby.game !== gameId) {
      const slug = games.find(item => (item.moduleId ?? item.slug) === lobby.game)?.slug ?? lobby.game;
      router.push(gameUrl(slug, { code: lobby.code }));
    } else if (continuous) {
      openMatch(lobby.code);
    } else {
      leaving.current = false;
      acceptLobby(lobby);
      visit(lobby.code);
      document.getElementById(`lobby-${lobby.code}`)?.scrollIntoView({ block: "nearest" });
    }
  }

  function openCreate() {
    if (busy || !connected || dixitLimit === 0) return;

    if (!userId) {
      openLogin();
      return;
    }

    if (ownedLobby) return;

    setError("");
    setSetup("create");
  }

  function openEdit(lobby: Lobby) {
    if (busy || lobby.hostId !== userId) return;

    setError("");
    setEditCode(lobby.code);
    setSetup("edit");
  }

  async function create(name?: string) {
    if (busy || !connected || ownedLobby || dixitLimit === 0) return;

    if (!userId) {
      openLogin();
      return;
    }

    const parsed = definition.options.safeParse(continuous ? { ...options, name } : options);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }

    leaving.current = false;
    setBusy(true);
    setError("");

    const payload = {
      development,
      ...(newCasual ? { casual: true as const } : {}),
      bots: development ? configuredBots : 0,
      onlyBots: development && onlyBots,
      game: gameIdSchema.parse(gameId),
      capacity: continuous ? definition.maxPlayers(options) : capacity,
      options: continuous ? gameOptionsSchema.parse(parsed.data) : options,
      entryAmount: development || newCasual || definition.beta || !definition.croins ? 0 : entryAmount,
    };

    if (
      !pendingCreate.current ||
      JSON.stringify({
        ...pendingCreate.current,
        requestId: undefined,
      }) !== JSON.stringify(payload)
    ) {
      pendingCreate.current = {
        ...payload,
        requestId: randomUUID(),
      };
    }

    try {
      const lobby = await createServerMatch(pendingCreate.current);

      pendingCreate.current = null;
      if (continuous) rememberPreferences({ ...preferences, options: lobby.options });

      setSetup(null);
      acceptLobby(lobby);
      if (continuous) openMatch(lobby.code);
      else visit(lobby.code);

      return lobby;
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível criar a sala."
      );
    } finally {
      setBusy(false);
    }
  }

  const cards = [
    ...listedRooms.map((lobby) => {
      const own = lobby.hostId === userId;
      const joined = (development && own && !continuous) || lobby.participants.some((person) => person.userId === userId);
      const pending = lobby.status === "lobby" ? lobby.pendingInvitations : [];
      const reserved = pending.some((person) => person.userId === userId);
      const seatLimit = Math.min(lobby.capacity, dixitLimit ?? Infinity);
      const filled = lobby.participants.length + pending.length + lobby.bots;
      const full = filled - Number(reserved) >= seatLimit;
      const priority = lobby.status !== "lobby"
        ? joined ? 2 : 5
        : own ? 0 : joined || reserved ? 1 : full ? 4 : 3;
      return { kind: "lobby" as const, lobby, joined, pending, reserved, full, seatLimit, priority };
    }),
    ...listedMatches.map((match) => {
      const playing = !!userId && match.controllerIds.includes(userId);
      return { kind: "match" as const, match, playing, priority: playing ? 2 : 5 };
    }),
  ].sort((a, b) => a.priority - b.priority);

  const rooms = (
    <section className="min-w-0 space-y-4" aria-label="Salas e partidas">
      {!connected && (
        <p
          role="status"
          className="rounded-2xl bg-contrast/6 p-4 text-center text-sm text-muted"
        >
          Conectando às salas…
        </p>
      )}

      {continuous && sessionReady && !userId && <Button onClick={openLogin}>Entrar na Croebet</Button>}

      <ul className="grid min-w-0 auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,100%),1fr))] gap-4">
        {(!development || permissions.canTestGames) && (
          <li className="min-w-0">
            <Button
              variant="flat"
              className={cn(
                "group flex h-full min-h-40 w-full flex-col items-center justify-center gap-4 rounded-panel border border-contrast/6 p-4 text-center text-foreground transition-colors",
                "hover:bg-contrast/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                "disabled:cursor-not-allowed disabled:opacity-50"
              )}
              disabled={busy || (!ownedLobby && (!connected || dixitLimit === 0))}
              onClick={() => ownedLobby ? returnToLobby(ownedLobby) : openCreate()}
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-contrast/6 group-hover:bg-tertiary transition-all">
                {ownedLobby ? <Play className="size-6" aria-hidden="true" /> : <Plus className="size-6" aria-hidden="true" />}
              </span>
              <span className="text-base font-semibold">{ownedLobby ? "Voltar à sala" : "Criar sala"}</span>
              {!ownedLobby && dixitLimit === 0 && <span className="text-sm font-normal">O Dixit precisa de um baralho publicado com pelo menos {dixitMinimumCards(definition.minPlayers)} cartas.</span>}
            </Button>
          </li>
        )}

        {cards.map((card) => {
          if (card.kind === "lobby") {
          const { lobby, joined, pending, reserved, full, seatLimit } = card;
          const active = lobby.status !== "lobby";
          const continuousStatus = continuousRooms.get(lobby.code)?.boardStatus;
          const continuousPlaying = continuousStatus === "playing";

          const people = [
            ...lobby.participants,
            ...pending,
            ...Array.from(
              { length: lobby.bots },
              (_, i) => ({
                userId: `bot-${i}`,
                username: `Bot ${i + 1}`,
                displayName: `Bot ${i + 1}`,
                avatarUrl: null,
                seat: lobby.participants.length + i,
                bot: true as const,
              })
            ),
          ];

          const filled = people.length;

          const host = lobby.participants.find(p => p.userId === lobby.hostId);
          const hostName = host ? playerName(host) : lobby.hostId === userId ? displayName || username || "Você" : "Administrador";
          const hostProfile = { ...host, name: hostName, username: host?.username ?? (lobby.hostId === userId ? username : null) };

          const cardHost = lobby.hostId === userId;

          const member = lobby.participants.some(
            (p) => p.userId === userId
          );

          const confirmedIds =
            lobby.status === "lobby"
              ? lobby.confirmedUserIds
              : [];

          const onlineIds =
            lobby.status === "lobby"
              ? lobby.onlineUserIds
              : [];

          const canCancel =
            development &&
            permissions.canTestGames &&
            cardHost &&
            active;

          const confirmed =
            !!userId && confirmedIds.includes(userId);

          const allConfirmed =
            lobby.entryAmount === 0 ||
            lobby.participants.every((p) =>
              confirmedIds.includes(p.userId)
            );

          const allOnline =
            lobby.game === "spyfall" || (pending.length === 0 &&
            lobby.participants.every((p) =>
              p.bot || onlineIds.includes(p.userId)
            ));

          const enoughPlayers =
            lobby.participants.length + lobby.bots >=
            definition.minPlayers;
          const deckTooSmall = dixitLimit !== undefined &&
            (dixitLimit === 0 || lobby.participants.length + lobby.bots > dixitLimit);
          const displayedCapacity = Math.max(filled, seatLimit);

          const nextSeat = filled;
          const canJoin = !active && !lobby.onlyBots;
          const join = lobby.status === "lobby" ? () => void act(lobby, "join") : undefined;

          const status: RoomCardStatus = active || continuousPlaying
            ? "active"
            : cardHost
              ? "own"
              : joined
                ? "joined"
                : full
                  ? "full"
                  : "open";

          const deckWarning = deckTooSmall
            ? dixitLimit
              ? `O baralho publicado permite até ${dixitLimit} jogadores.`
              : "Publique um baralho para iniciar."
            : undefined;
          const title = continuous && "name" in lobby.options ? lobby.options.name : null;
          const description = continuous ? (continuousStatus === "finished" ? "Último tabuleiro concluído" : continuousPlaying ? undefined : "Aguardando tabuleiro") : active
            ? undefined
            : joined && cardHost
              ? deckWarning ?? (!enoughPlayers
                ? "Aguardando jogadores"
                : lobby.game !== "spyfall" && pending.length > 0
                  ? "Aguardando convidados"
                  : !allOnline
                    ? "Jogadores offline"
                    : !allConfirmed
                      ? "Aguardando confirmações"
                      : undefined)
              : joined && (lobby.entryAmount === 0 || confirmed)
                ? "Aguardando o host"
                : undefined;

          return (
            <li key={lobby.code} id={`lobby-${lobby.code}`} className="min-w-0">
              <RoomCard
                title={title ?? <>Sala de <ProfileLink profile={hostProfile}>{hostName}</ProfileLink></>}
                titleText={title ?? `Sala de ${hostName}`}
                status={status}
                edit={!continuous && !active && joined && cardHost && (
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Editar sala"
                    disabled={busy || !connected}
                    onClick={() => openEdit(lobby)}
                  >
                    <Edit className="size-4" aria-hidden="true" />
                  </Button>
                )}
                settings={<>{lobby.casual && <Badge variant="secondary">Casual</Badge>}{gameSettingBadges(
                  getGameDefinition(gameId)!,
                  lobby.options
                ).map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>
                    {badge.label}
                  </Badge>
                ))}</>}
                entryAmount={lobby.entryAmount}
                seatsLabel={active ? "Jogadores da partida" : "Vagas do lobby"}
                count={active ? (
                  <><span className="sr-only">Jogadores: </span>{filled}</>
                ) : (
                  <span aria-label={`${filled} de ${displayedCapacity} lugares ocupados`}>
                    {filled} / {displayedCapacity}
                  </span>
                )}
                description={description}
                seats={Array.from({ length: active ? filled : displayedCapacity }).map((_, i) => {
                    const person = people[i];
                    const rosterPlayer = person && lobby.participants.find(player => player.userId === person.userId);
                    const seatKind = rosterPlayer?.bot || person?.userId.startsWith("bot-")
                      ? "Bot" : rosterPlayer?.localControllerId ? "Local" : undefined;
                    const customSeat = lobby.casual && rosterPlayer && seatKind;

                    const pending =
                      !!person &&
                      lobby.status === "lobby" &&
                      !lobby.participants.some(
                        (p) => p.userId === person.userId
                      );

                    const offline =
                      !!person &&
                      lobby.status === "lobby" &&
                      lobby.participants.some(
                        (p) => p.userId === person.userId
                      ) &&
                      person.userId !== userId &&
                      !lobby.onlineUserIds.includes(
                        person.userId
                      );

                    const dim =
                      !!person &&
                      seatKind !== "Bot" &&
                      (pending || offline);

                    const entryPending =
                      lobby.status === "lobby" &&
                      lobby.entryAmount > 0 &&
                      !!person &&
                      lobby.participants.some((p) => p.userId === person.userId) &&
                      !confirmedIds.includes(person.userId);
                    const entryPendingLabel = entryPending
                      ? `${playerName(person)} ainda precisa confirmar a aposta`
                      : undefined;

                    const seatLabel = person
                      ? `${playerName(person)}, vaga ${i + 1}${seatKind ? `, ${seatKind}` : ""}${entryPending ? ", aposta pendente" : ""}`
                      : `Disponível, vaga ${i + 1}`;

                    return (
                      <li
                        key={person?.userId ?? i}
                        aria-label={seatLabel}
                        title={person ? [playerName(person), seatKind, rosterPlayer?.difficulty && botDifficultyLabels[rosterPlayer.difficulty]].filter(Boolean).join(" · ") : "Disponível"}
                        className="relative shrink-0"
                      >
                        {person ? (
                          <span className="relative block">
                            <ProfileLink profile={{ ...person, name: playerName(person) }} aria-label={playerName(person)} className="block">
                              <ProfileAvatar
                                profile={{ ...person, name: playerName(person) }}
                                size="lg"
                                className={dim ? "opacity-40" : undefined}
                              />
                            </ProfileLink>

                            {entryPending && (
                              <span
                                aria-hidden="true"
                                title={entryPendingLabel}
                                className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full border border-surface bg-neutral-900 text-amber-400"
                              >
                                <Clock3 className="size-3" />
                              </span>
                            )}


                            {customSeat && <span aria-hidden="true" className="absolute -bottom-1 -left-1 grid size-5 place-items-center rounded-full border border-surface bg-surface">
                              {rosterPlayer.bot ? <Bot className="size-3" /> : <UserRound className="size-3" />}
                            </span>}
                            {customSeat && cardHost && !active && <Button
                              variant="secondary" size="icon" className="absolute -right-1 -top-1 size-6 rounded-full"
                              aria-label={`Editar ${playerName(person)}`}
                              disabled={busy || !connected}
                              onClick={() => setSeatEditor({ code: lobby.code, player: rosterPlayer })}>
                              <Edit className="size-3" aria-hidden="true" />
                            </Button>}
                            {!continuous && cardHost &&
                              !customSeat &&
                              member &&
                              !active &&
                              person.userId !== userId &&
                              !person.userId.startsWith(
                                "bot-"
                              ) && (
                                <KickPlayer
                                  code={lobby.code}
                                  version={lobby.version}
                                  userId={person.userId}
                                  name={playerName(person)}
                                  compact
                                  disabled={busy || !connected}
                                  onSuccess={(response) => {
                                    if (
                                      response.status === "lobby"
                                    ) {
                                      acceptLobby(response);
                                    }
                                  }}
                                />
                              )}
                          </span>
                        ) : !continuous && !active && joined && (cardHost || lobby.game === "spyfall") && i === nextSeat ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="relative size-14 rounded-full! border-0 p-0"
                            aria-label={lobby.casual ? "Adicionar participante" : "Convidar jogadores"}
                            title={lobby.casual ? "Adicionar participante" : "Convidar jogadores"}
                            disabled={busy || !connected}
                            onClick={() => {setInviteProfiles(cardHost);setInviteCode(lobby.code);}}
                          >
                            <SeatOutline />
                            <Plus className="size-4" aria-hidden="true" />
                          </Button>
                        ) : canJoin && !joined ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="relative size-14 rounded-full! border-0 p-0"
                            aria-label={`Entrar na sala de ${hostName}, vaga ${i + 1}`}
                            title="Entrar na sala"
                            disabled={busy || !connected || full}
                            onClick={join}
                          >
                            <SeatOutline />
                            <UserRound className="size-4 text-muted" aria-hidden="true" />
                          </Button>
                        ) : (
                          <span className="relative flex size-14 items-center justify-center rounded-full">
                            <SeatOutline />
                            <UserRound className="size-4 text-muted" aria-hidden="true" />
                          </span>
                        )}
                      </li>
                    );
                })}
                actions={
                  <>
                    {active && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          onTestStarted?.(lobby.code)
                        }
                      >
                        {member ? (
                          <Play className="size-4" aria-hidden="true" />
                        ) : (
                          <Eye className="size-4" aria-hidden="true" />
                        )}
                        {member ? "Continuar" : "Assistir"}
                      </Button>
                    )}

                    {canCancel && (
                      <MatchExitControl
                        label="Cancelar"
                        match={lobby}
                        onIndividual={
                          active && !lobby.onlyBots && definition.bots !== false
                            ? async () => {
                                await managementRequest(
                                  `/matches/${lobby.code}/abandon`,
                                  {
                                    parse: (v: unknown) => v,
                                  },
                                  "POST",
                                  {
                                    commandId: randomUUID(),
                                    expectedVersion: lobby.version,
                                  }
                                );
                              }
                            : undefined
                        }
                        onEndTest={() => cancelTest(lobby.code)}
                      />
                    )}

                    {canJoin && !joined && reserved && (
                      <Button
                        variant="secondary"
                        disabled={
                          busy ||
                          !connected ||
                          full
                        }
                        onClick={join}
                      >
                        Aceitar convite
                      </Button>
                    )}

                    {canJoin && !joined && !reserved && (
                      <Button
                        className="min-w-24 bg-tertiary text-white"
                        disabled={
                          busy ||
                          !connected ||
                          full
                        }
                        onClick={join}
                      >
                        {full ? "Lotada" : "Entrar"}
                      </Button>
                    )}

                    {!active && joined && cardHost && (
                      <>
                        <Button variant="ghost" disabled={busy || !connected} onClick={() => {
                          setError("");
                          setCloseCode(lobby.code);
                        }}>
                          Encerrar sala
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={busy || !connected}
                          onClick={() => void act(lobby, "leave")}
                        >
                          Sair
                        </Button>

                        <Button
                          className="min-w-24 bg-tertiary text-white"
                          disabled={busy || !connected || (!continuous && (!enoughPlayers || !allOnline || !allConfirmed || deckTooSmall))}
                          onClick={() => {
                            if (continuous) openMatch(lobby.code);
                            else void act(lobby, "start");
                          }}
                        >
                          {continuous ? "Abrir sala" : "Iniciar"}
                        </Button>
                      </>
                    )}

                    {!active && joined && !cardHost && (
                      <>
                        <Button
                          variant="secondary"
                          disabled={busy || !connected}
                          onClick={() => void act(lobby, "leave")}
                        >
                          Sair
                        </Button>

                        {continuous && <Button className="bg-tertiary text-white" onClick={() => openMatch(lobby.code)}>Abrir sala</Button>}
                        {lobby.entryAmount > 0 && !confirmed ? (
                          <Button
                            className="bg-tertiary text-white"
                            disabled={busy || !connected}
                            onClick={() =>
                              void confirmEntry(lobby)
                            }
                          >
                            Confirmar entrada
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <span aria-hidden="true"><CroinIcon /></span>
                              {formatBalance.format(lobby.entryAmount)}
                              <span className="sr-only"> Croins</span>
                            </span>
                          </Button>
                        ) : null}
                      </>
                    )}
                  </>
                }
              />
            </li>
          );
          }
          const { match, playing } = card;
          const host = match.participants.find((person) => person.userId === match.hostId);

          return (
            <li key={match.code} className="min-w-0">
              <RoomCard
                title={<>Sala de <ProfileLink profile={playerProfile(match.participants, host?.seat ?? -1, playerName(host))}>{playerName(host)}</ProfileLink></>}
                titleText={`Sala de ${playerName(host)}`}
                status="active"
                settings={<>{match.casual && <Badge variant="secondary">Casual</Badge>}{gameSettingBadges(
                  getGameDefinition(gameId)!,
                  match.options
                ).map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>{badge.label}</Badge>
                ))}</>}
                entryAmount={match.entryAmount}
                seatsLabel="Jogadores da partida"
                count={<><span className="sr-only">Jogadores: </span>{match.participants.length}</>}
                description={<>Rodada {match.round}</>}
                seats={match.participants.map((person) => {
                    const name = playerName(person);
                    const profile = playerProfile(match.participants, person.seat, name);
                    return (
                      <li key={person.seat} title={name} className="relative shrink-0">
                        <ProfileLink profile={profile} aria-label={name} className="block">
                          <ProfileAvatar profile={profile} size="lg" />
                        </ProfileLink>
                      </li>
                    );
                  })}
                actions={
                  <Button
                    variant={playing ? "default" : "secondary"}
                    onClick={() => openMatch(match.code)}
                  >
                    {playing ? <Play className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                    {playing ? "Continuar" : "Assistir"}
                  </Button>
                }
              />
            </li>
          );
        })}
      </ul>
    </section>
  );

  const editRoom = editCode
    ? listedRooms.find(
        (lobby): lobby is Lobby =>
          lobby.status === "lobby" && lobby.code === editCode
      ) ?? null
    : null;

  const setupEditing = setup === "edit" && !!editRoom;
  const editDefinition = getGameDefinition(gameId)!;

  const editSettings = editRoom
    ? gameOptionsSchema.parse(
        editDefinition.options.parse(editRoom.options)
      )
    : newSettings;

  const editCapacity = editRoom?.capacity ?? capacity;
  const editEntry = editRoom?.entryAmount ?? entryAmount;

  return (
    <div className="w-full space-y-4">
      <div
        className={cn(
          "grid min-w-0 items-start gap-4",
          definition.ranked === false ? "xl:grid-cols-[21rem_minmax(0,1fr)]" : "xl:grid-cols-[21rem_minmax(0,1fr)_21rem]",
          columnHeight
        )}
      >
        <LobbyAside
          game={game}
          definition={definition}
          development={development}
          settings={settings}
          rules={navigation ? options => <>{rules?.(options)}{navigation}</> : rules}
        />

        <div className="@container min-w-0">
          {secondaryContent ?? rooms}
        </div>

        {definition.ranked !== false && <GameRanking
          gameName={game.name}
          rankings={rankings}
          className="max-h-[calc((var(--column-height)_-_1rem)/2)] xl:sticky xl:top-(--header-height) xl:h-(--column-height) xl:max-h-none"
        />}
      </div>

      <LobbyCreateDialog
        open={setup !== null && (setup !== "edit" || !!editRoom)}
        onOpenChange={(open) => {
          if (!open) {
            setSetup(null);
            setEditCode(null);
          }
        }}
        definition={setupEditing ? editDefinition : definition}
        playerLimit={dixitLimit}
        settings={setupEditing ? editSettings : newSettings}
        capacity={setupEditing ? editCapacity : capacity}
        entry={setupEditing ? editEntry : entryAmount}
        bots={configuredBots}
        onlyBots={onlyBots}
        development={development}
        casual={setupEditing ? !!editRoom?.casual : newCasual}
        economy={economy}
        busy={busy}
        connected={connected}
        error={setup !== null ? error : ""}
        editing={setupEditing}
        onChange={
          setupEditing
            ? (options, capacity, entry, choice) => {
                void configure(options, capacity, entry, choice);
              }
            : configureNew
        }
        onBots={setBots}
        onOnlyBots={setOnlyBots}
        onCasualChange={casual => rememberPreferences({ ...preferences, casual })}
        onReturn={setup === "create" && ownedLobby ? () => returnToLobby(ownedLobby) : undefined}
        onCreate={name => void create(name)}
      />

      {inviteCode && (
        <InvitePlayers
          key={inviteCode}
          allowProfiles={inviteProfiles}
          allowLocalPlayers={gameId === "spyfall"}
          casualLobby={inviteLobby?.casual ? inviteLobby : undefined}
          difficulty={definition.casual?.botDifficulty}
          onLobbyChange={acceptLobby}
          gameSlug={game.slug}
          code={inviteCode}
          open
          onOpenChange={(open) => {
            if (!open) setInviteCode(null);
          }}
        />
      )}

      {seatEditor && editingSeatLobby && <CasualSeatDialog
        key={seatEditor.player.userId}
        lobby={editingSeatLobby}
        player={seatEditor.player}
        difficulty={definition.casual?.botDifficulty}
        onSave={lobby => { acceptLobby(lobby); setSeatEditor(null); }}
        onClose={() => setSeatEditor(null)}
      />}

      <Dialog open={!!closingRoom && closingRoom.hostId === userId} onOpenChange={(open) => {
        if (!open && !busy) {
          setCloseCode(null);
          setError("");
        }
      }}>
        <DialogContent>
          <DialogTitle>Encerrar sala?</DialogTitle>
          <DialogDescription className="mt-3 text-sm text-muted">Os participantes serão avisados e a sala será fechada para todos.</DialogDescription>
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <DialogClose asChild><Button variant="secondary" disabled={busy}>Cancelar</Button></DialogClose>
            <Button variant="destructive" loading={busy} disabled={!connected || !closingRoom} onClick={() => {
              if (closingRoom) void act(closingRoom, "close");
            }}>Confirmar encerramento</Button>
          </div>
        </DialogContent>
      </Dialog>

      {setup === null && !closingRoom && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
