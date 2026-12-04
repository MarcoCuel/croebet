"use client";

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
import { Clock3, Edit, Eye, Play, Plus, UserRound, UsersRound } from "lucide-react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getGameDefinition,
  gameIdSchema,
  gameOptionsSchema,
  gameSettingBadges,
  commandResultSchema,
  dixitMinimumCards,
  lobbyActionResultSchema,
  continuousStartSchema,
} from "@croebet/shared";
import type {
  GameRecord,
  CreateMatch,
  Lobby,
  LobbyList,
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
import { InvitePlayers } from "./invite-players";
import { KickPlayer } from "./kick-player";
import { LobbyAside } from "./lobby-aside";
import { ContinuousBoardStart } from "./codenames/continuous-board-start";
import { LobbyCreateDialog } from "./lobby-create";
import { playerName, playerProfile } from "./player-name";
import {
  readGamePreferences,
  saveGamePreferences,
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
  own: { label: "Sua sala", className: "text-muted" },
  joined: { label: "", className: "text-muted" },
  open: { label: "", className: "text-tertiary" },
  full: { label: "", className: "text-muted" },
  active: { label: "Em andamento", className: "text-secondary" },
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
        <p className="mr-auto min-w-0 truncate text-base font-semibold" title={titleText}>
          {title}
        </p>
        {state.label && (
          <span className={cn("flex shrink-0 items-center gap-2 text-sm font-medium", state.className)}>
            {status === "active" && (
              <span className="size-2 rounded-full bg-current" aria-hidden="true" />
            )}
            {state.label}
          </span>
        )}
        {edit}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {settings}
        </div>
        {entryAmount > 0 && (
          <span
            className="ml-auto flex shrink-0 items-center gap-2 text-sm font-medium text-muted tabular-nums"
            title={`Entrada: ${formatBalance.format(entryAmount)} Croins`}
          >
            <span aria-hidden="true"><CroinIcon className="size-4 text-[0.5rem]" /></span>
            <span className="sr-only">Entrada em Croins: </span>
            {formatBalance.format(entryAmount)}
          </span>
        )}
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 pt-4">
        <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-label={seatsLabel}>
          {seats}
        </ul>
        <span className="flex shrink-0 items-center gap-2 text-sm text-muted tabular-nums">
          {status === "active" && <UsersRound className="size-4" aria-hidden="true" />}
          {count}
        </span>
      </div>

      <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {description && (
          <p className="flex min-w-0 flex-1 basis-28 items-center gap-2 text-sm leading-snug text-muted">
            {status !== "active" && <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />}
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

function SeatOutline() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full text-contrast/20"
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="32"
        cy="32"
        r="32"
        stroke="currentColor"
        strokeWidth="1"
        strokeDasharray="3 5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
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
  const continuous = getGameDefinition(gameId)?.continuous === true;

  const scopeDirectory = (next: LobbyList): LobbyList => ({
    ...next,
    owned:
      (next.ownedLobbies ?? (next.owned ? [next.owned] : [])).find(
        (lobby) => lobby.game === gameId
      ) ?? null,
    active: next.active?.game === gameId ? next.active : null,
  });

  const [room, setRoom] = useState<Lobby | null>(
    initial.lobby?.game === gameId ? initial.lobby : null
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

  const preferences = useMemo(
    () =>
      hydrated
        ? readGamePreferences(gameId)
        : {
            count: definition.minPlayers,
            options: gameOptionsSchema.parse(definition.defaults),
          },
    [hydrated, gameId, definition]
  );

  const [chosenCapacity, setCapacity] = useState<number>();
  const capacity = Math.min(chosenCapacity ?? preferences.count, Math.max(definition.minPlayers, dixitLimit ?? Infinity));

  const [bots, setBots] = useState(0);
  const [onlyBots, setOnlyBots] = useState(false);
  const configuredBots = Math.min(bots, capacity - (onlyBots ? 0 : 1));

  const [chosenOptions, setOptions] =
    useState<Lobby["options"]>();

  const options = chosenOptions ?? preferences.options;

  const [entryAmount, setEntryAmount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<"create" | "edit" | null>(null);
  const [editCode, setEditCode] = useState<string | null>(null);
  const [inviteProfiles,setInviteProfiles] = useState(true);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [startCode, setStartCode] = useState<string | null>(null);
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
        development: !continuous && development && permissions.canManageSite,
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
          development: !continuous && development && permissions.canManageSite,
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
      if (continuous && next.board?.status === "playing" &&
          next.room.participants.some(person => person.userId === userId)) openMatch(next.room.code);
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

  const connected = useRoomLive(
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
    getGameDefinition(gameId, room?.options)!.options.parse(room?.options ?? options)
  );

  const newSettings = gameOptionsSchema.parse(
    definition.options.parse(options)
  );

  const lobbiesByCode = new Map<string, Lobby>();
  const continuousRooms = new Map(directory.continuousRooms?.map(item => [item.room.code, item]));
  const lobbyCandidates = continuous
    ? [...continuousRooms.values()].map(item => item.room)
    : development
    ? [...(directory.testLobbies ?? [])]
    : [...directory.items, ...directory.joined, ...(directory.owned ? [directory.owned] : [])];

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
    ? openRooms.find((lobby) => lobby.hostId === userId) ?? null
    : null;

  const hasLobby = !!editableRoom;
  const ownsLobbyInOtherMode = development ? !!directory.owned
    : !!directory.testLobbies?.some((lobby) => lobby.game === gameId && lobby.hostId === userId);
  const creationBlocked = hasLobby || ownsLobbyInOtherMode;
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

  function rememberChoice(
    choice: Partial<Lobby["options"] & { count: number }>
  ) {
    if (!Object.keys(choice).length) return;

    if (choice.count !== undefined) {
      setCapacity(choice.count);
    }

    const { count: chosenCount, ...changed } = choice;

    const nextOptions = gameOptionsSchema.parse(
      definition.options.parse({
        ...options,
        ...changed,
      })
    );

    setOptions(nextOptions);

    try {
      saveGamePreferences(
        gameId,
        chosenCount ?? capacity,
        nextOptions
      );
    } catch {}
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
        rememberChoice(choice);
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
    choice: Partial<Lobby["options"] & { count: number }> = {}
  ) {
    setBots((n) =>
      Math.min(n, nextCapacity - (onlyBots ? 0 : 1))
    );

    setOptions(nextOptions);
    setCapacity(nextCapacity);
    setEntryAmount(nextEntry);

    rememberChoice(choice);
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
          if (!continuous) visit(response.code);
          else if (continuousRooms.get(response.code)?.boardStatus === "playing") openMatch(response.code);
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

  function openCreate() {
    if (busy || !connected || dixitLimit === 0) return;

    if (!userId) {
      openLogin();
      return;
    }

    if (creationBlocked) return;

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
    if (busy || !connected || creationBlocked || dixitLimit === 0) return;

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
      bots: configuredBots,
      onlyBots,
      game: gameIdSchema.parse(gameId),
      capacity: continuous ? definition.maxPlayers(options) : capacity,
      options: continuous ? gameOptionsSchema.parse(parsed.data) : options,
      entryAmount: development ? 0 : entryAmount,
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

      setSetup(null);
      acceptLobby(lobby);
      if (!continuous) visit(lobby.code);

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

      <ul className="grid min-w-0 auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(30rem,100%),1fr))] gap-4">
        {!hasLobby && (!continuous || permissions.canManageSite) && (
          <li key="create-room" className="min-w-0">
            <Button
              variant="flat"
              className={cn(
                "group flex h-full min-h-40 w-full flex-col items-center justify-center gap-4 rounded-panel border border-contrast/6 p-4 text-center text-foreground transition-colors",
                "hover:bg-contrast/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                "disabled:cursor-not-allowed disabled:opacity-50"
              )}
              disabled={busy || !connected || creationBlocked || dixitLimit === 0}
              onClick={openCreate}
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-contrast/6 group-hover:bg-tertiary transition-all">
                <Plus className="size-6" aria-hidden="true" />
              </span>
              <span className="text-base font-semibold">Criar sala</span>
              {ownsLobbyInOtherMode && <span className="text-sm font-normal">Você já tem uma sala aberta neste jogo.</span>}
              {dixitLimit === 0 && <span className="text-sm font-normal">O Dixit precisa de um baralho publicado com pelo menos {dixitMinimumCards(definition.minPlayers)} cartas.</span>}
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
            permissions.canManageSite &&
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
            pending.length === 0 &&
            lobby.participants.every((p) =>
              onlineIds.includes(p.userId)
            );

          const enoughPlayers =
            lobby.participants.length + lobby.bots >=
            definition.minPlayers;
          const deckTooSmall = dixitLimit !== undefined &&
            (dixitLimit === 0 || lobby.participants.length + lobby.bots > dixitLimit);
          const displayedCapacity = Math.max(filled, seatLimit);

          const nextSeat = filled;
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
                : pending.length > 0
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
            <li key={lobby.code} className="min-w-0">
              <RoomCard
                title={title ?? <>Sala de <ProfileLink profile={hostProfile}>{hostName}</ProfileLink></>}
                titleText={title ?? `Sala de ${hostName}`}
                status={status}
                edit={!continuous && !active && joined && cardHost && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-muted"
                    aria-label="Editar sala"
                    disabled={busy || !connected}
                    onClick={() => openEdit(lobby)}
                  >
                    <Edit className="size-4" aria-hidden="true" />
                  </Button>
                )}
                settings={gameSettingBadges(
                  getGameDefinition(gameId, lobby.options)!,
                  lobby.options
                ).map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>
                    {badge.label}
                  </Badge>
                ))}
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
                      !person.userId.startsWith("bot-") &&
                      (pending || offline);

                    const seatLabel = person
                      ? `${playerName(person)}, vaga ${i + 1}`
                      : `Disponível, vaga ${i + 1}`;

                    return (
                      <li
                        key={person?.userId ?? i}
                        aria-label={seatLabel}
                        title={person ? playerName(person) : "Disponível"}
                        className="relative shrink-0"
                      >
                        {person ? (
                          <span className="relative block size-10">
                            <ProfileLink profile={{ ...person, name: playerName(person) }} aria-label={playerName(person)} className="block">
                              <ProfileAvatar
                                profile={{ ...person, name: playerName(person) }}
                                className={cn("size-10", dim && "opacity-40")}
                              />
                            </ProfileLink>

                            {person.userId === lobby.hostId && (
                              <span
                                className="pointer-events-none absolute -top-2 -left-1"
                                title="Host"
                              >
                                <Image
                                  src="/host.svg"
                                  width={21}
                                  height={20}
                                  className="h-5 w-auto"
                                  alt="Host"
                                />
                              </span>
                            )}

                            {!continuous && cardHost &&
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
                        ) : !continuous && !active && joined && (cardHost || game.slug === "spyfall") && i === nextSeat ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="relative size-10 rounded-full! border-0 p-0"
                            aria-label="Convidar jogadores"
                            title="Convidar jogadores"
                            disabled={busy || !connected}
                            onClick={() => {setInviteProfiles(cardHost);setInviteCode(lobby.code);}}
                          >
                            <SeatOutline />
                            <Plus className="size-4" aria-hidden="true" />
                          </Button>
                        ) : !active && !joined ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="relative size-10 rounded-full! border-0 p-0"
                            aria-label={`Entrar na sala de ${hostName}, vaga ${i + 1}`}
                            title="Entrar na sala"
                            disabled={busy || !connected || full}
                            onClick={join}
                          >
                            <SeatOutline />
                            <UserRound className="size-4 text-muted" aria-hidden="true" />
                          </Button>
                        ) : (
                          <span className="relative flex size-10 items-center justify-center rounded-full">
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
                          active && !lobby.onlyBots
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

                    {!active && !joined && reserved && (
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

                    {!active && !joined && !reserved && (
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
                            if (!continuous) void act(lobby, "start");
                            else if (continuousPlaying || continuousStatus === "finished") openMatch(lobby.code);
                            else { setError(""); setStartCode(lobby.code); }
                          }}
                        >
                          {continuousPlaying || continuousStatus === "finished" ? "Continuar" : "Iniciar"}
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

                        {continuous && <Button className="bg-tertiary text-white" onClick={() => openMatch(lobby.code)}>Continuar</Button>}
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
                              <span aria-hidden="true"><CroinIcon className="size-4 text-[0.5rem]" /></span>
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
                settings={gameSettingBadges(
                  getGameDefinition(gameId, match.options)!,
                  match.options
                ).map((badge) => (
                  <Badge key={badge.label} variant={badge.variant}>{badge.label}</Badge>
                ))}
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
                          <ProfileAvatar profile={profile} className="size-10" />
                        </ProfileLink>
                        {person.userId === match.hostId && (
                          <span className="pointer-events-none absolute -top-2 -left-1" title="Host">
                            <Image src="/host.svg" width={21} height={20} className="h-5 w-auto" alt="Host" />
                          </span>
                        )}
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
  const editDefinition = getGameDefinition(gameId, editRoom?.options)!;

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
        onCreate={name => void create(name)}
      />

      {startCode && <Dialog open onOpenChange={open => { if (!open && !busy) { setStartCode(null); setError(""); } }}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Iniciar tabuleiro</DialogTitle>
          <ContinuousBoardStart disabled={busy || !connected} error={error} onStart={async masterSlots => {
            const lobby = lobbiesByCode.get(startCode);
            if (!lobby) return;
            setBusy(true);
            setError("");
            try {
              await managementRequest(`/matches/${lobby.code}/board`, lobbyActionResultSchema, "POST",
                continuousStartSchema.parse({ commandId: randomUUID(), expectedVersion: lobby.version, masterSlots }));
              setStartCode(null);
              if (!navigating.current) openMatch(lobby.code);
            } catch (reason) {
              setError(reason instanceof Error ? reason.message : "Não foi possível iniciar o tabuleiro.");
            } finally { setBusy(false); }
          }} />
        </DialogContent>
      </Dialog>}

      {inviteCode && (
        <InvitePlayers
          key={inviteCode}
          allowProfiles={inviteProfiles}
          gameSlug={game.slug}
          code={inviteCode}
          open
          onOpenChange={(open) => {
            if (!open) setInviteCode(null);
          }}
        />
      )}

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

      {setup === null && !closingRoom && !startCode && error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
