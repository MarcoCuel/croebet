import { maintainLobbies } from "./lobby-maintenance.ts";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import { matchWatchSchema, realtimeRequestSchema, type OnlineUsers, type RealtimeReply } from "@croebet/shared";
import { tokenHash, validCsrf } from "../auth/security.ts";
import { getRoomSync, listPersonalMatches, listMatches, listLobbies, MatchError, readLobbyInvitations, readOnlineCount, readOnlineUsers } from "./service.ts";
import { matchNotificationSchema, notificationRefresh, type Refresh } from "./notifications.ts";
import { applyRealtimeRequest } from "./realtime-actions.ts";
import { createWatchLimit } from "./watch-limit.ts";
import { clientAddress } from "../../client-address.ts";
import type { PushService } from "../push/service.ts";

type Options = { sessionName: string; maxConnections?: number; trustCloudflareProxy?: boolean; csrfName: string; csrfSecret: string; environment: string; origins?: readonly string[]; limit: (key: string, maximum: number) => Promise<boolean>; push?: PushService };
type Connection = { actor: string | null; visitorId: string; displayName?: string; spectating?: boolean; spectatorSignature?: string; address: string; session: string; code?: string; version: number; signature: string; directory: string; invitations: string; matches: string; personal: string; personalCodes: Set<string>; watching: boolean; directoryWatching: boolean; pending: Refresh; refreshQueued: boolean; tail: Promise<void>; presence: Map<string,string> };
type LiveSocket = Omit<Socket, "data"> & { data: Connection };
const errorReply = (error: unknown): RealtimeReply => ({ ok: false, error: error instanceof MatchError ? { code: error.code, message: error.message } : error instanceof z.ZodError ? { code: "INVALID_INPUT", message: "Dados inválidos." } : { code: "UNAVAILABLE", message: "Não foi possível conectar. Tente novamente." } });

export function matchLive(app: FastifyInstance, pool: Pool, options: Options) {
  const io = new Server(app.server, {
    path: "/api/v1/realtime", addTrailingSlash: false, serveClient: false, transports: ["websocket"],
    maxHttpBufferSize: 65536, pingInterval: 15000, pingTimeout: 10000,
    allowRequest: (request, done) => done(null, !!request.headers.origin && !!options.origins?.includes(request.headers.origin)),
  });
  const allowWatch = createWatchLimit();
  let listener: PoolClient | undefined;
  let listening: Promise<void> | undefined;
  let stopping = false;
  let maintenance: Promise<void> | undefined;
  let onlineCount: number | undefined;
  let onlineDirectory: Promise<OnlineUsers> | undefined;
  let onlineSignature = "";
  const onlineRoom = "online-users";
  const pendingWork = new Map<Promise<void>, { kind: string; started: number }>();

  function visitorCount() {
    return new Set([...io.sockets.sockets.values()].filter(socket => !socket.data.actor).map(socket => socket.data.visitorId)).size;
  }

  function publishOnlineCount(count: number) {
    const visitors = visitorCount();
    io.emit("online-visitors", visitors);
    count += visitors;
    if (onlineCount === count) return;
    onlineCount = count;
    io.emit("online-count", count);
  }
  async function sendOnlineCount(socket: LiveSocket) {
    const count = await readOnlineCount(pool);
    if (onlineCount === count + visitorCount()) {
      socket.emit("online-count", count + visitorCount());
      socket.emit("online-visitors", visitorCount());
    }
    else publishOnlineCount(count);
  }

  function syncOnlineUsers() {
    onlineDirectory ??= readOnlineUsers(pool).then(items => {
      const signature = JSON.stringify(items);
      if (signature !== onlineSignature) {
        onlineSignature = signature;
        io.to(onlineRoom).emit("online-users", items);
      }
      publishOnlineCount(items.length);
      return items;
    }).finally(() => { onlineDirectory = undefined; });
    return onlineDirectory;
  }

  async function authorize(c: Connection) {
    if (!c.actor) return;
    const result = await pool.query(`select 1 from sessions s join users u on u.id=s.user_id
      where s.token_hash=$1 and s.user_id=$2 and u.status='active'
      and s.expires_at>clock_timestamp() and s.idle_expires_at>clock_timestamp()
      and exists(select 1 from application_environment where id=1 and environment=$3)`, [c.session, c.actor, options.environment]);
    if (!result.rows.length) throw new MatchError("UNAUTHENTICATED", 401, "Entre novamente.");
  }
  function close(socket: LiveSocket, error: unknown) {
    const reply = errorReply(error);
    if (!reply.ok) socket.emit("closed", reply.error);
    socket.disconnect(true);
  }
  function track(kind: string, task: Promise<void>) {
    const pending = task.finally(() => { pendingWork.delete(pending); });
    pendingWork.set(pending, { kind, started: Date.now() });
    return pending;
  }
  function enqueue(socket: LiveSocket, kind: string, action: () => Promise<void>) {
    if (stopping) return;
    socket.data.tail = track(kind, socket.data.tail.then(async () => {
      if (socket.connected) await action();
    }).catch(error => close(socket, error)));
  }
  async function syncPresence(c: Connection) {
    const joined=c.actor ? await pool.query<{id:string}>(`select m.id from game_matches m join game_match_players p on p.match_id=m.id where p.controller_id=$1 and m.continuous_room_id is null and m.status in ('lobby','playing') union select id from game_matches where owner_id=$1 and development and status='lobby'`,[c.actor]) : {rows:[]};
    const wanted=new Set(joined.rows.map(row=>row.id));
    for(const [room,id] of c.presence)if(!wanted.has(room)){
      await pool.query("delete from match_presence where id=$1",[id]);c.presence.delete(room);
    }
    for(const room of wanted)if(!c.presence.has(room)){
      const id=randomUUID();
      await pool.query("insert into match_presence(id,match_id,user_id,expires_at) values($1,$2,$3,clock_timestamp()+interval '30 seconds')",[id,room,c.actor]);
      c.presence.set(room,id);
    }
  }
  function publishSpectators(code: string) {
    const members = io.sockets.adapter.rooms.get(`match:${code}`);
    if (!members) return;
    const sockets = [...members].flatMap(id => {
      const socket = io.sockets.sockets.get(id);
      return socket ? [socket as LiveSocket] : [];
    });
    const spectators = new Map<string, string>();
    for (const { data } of sockets) {
      if (data.spectating && data.actor && data.displayName) spectators.set(data.actor, data.displayName);
    }
    const names = [...spectators.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const signature = JSON.stringify(names);
    for (const socket of sockets) {
      if (socket.data.spectatorSignature === signature) continue;
      socket.data.spectatorSignature = signature;
      socket.emit("match-spectators", { code, names });
    }
  }
  async function refresh(socket: LiveSocket, flags: Refresh) {
    const c = socket.data;
    await authorize(c);
    if (flags.presence) await syncPresence(c);
    if (flags.personal && c.actor) {
      const personal = await listPersonalMatches(pool, c.actor);
      c.personalCodes = new Set(personal.items.map(item => item.code));
      const signature = JSON.stringify(personal);
      if (signature !== c.personal) { socket.emit("personal-matches", personal); c.personal = signature; }
    }
    if (flags.room && c.watching && c.code) {
      try {
        const sync = await getRoomSync(pool, c.actor, c.code, c.version, c.session);
        const match = sync.board ?? sync.room;
        const seat = match.participants.find(person => person.userId === c.actor)?.seat;
        const spectating = !!c.actor && match.status === "playing" && (seat === undefined ||
          ("game" in match.state && match.state.game === "codenames" && !match.state.players[seat]?.team));
        const spectatorListChanged = c.spectating !== spectating || c.spectatorSignature === undefined;
        c.spectating = spectating;
        if (spectatorListChanged) publishSpectators(c.code);
        const signature = JSON.stringify([sync.room, sync.board]);
        if (signature !== c.signature || sync.room.version !== c.version) {
          socket.emit("room", sync);
          c.version = sync.room.version; c.signature = signature;
        }
      } catch (error) {
        // Losing a table does not remove the user's global invitation connection.
        if (!(error instanceof MatchError)) throw error;
        socket.emit("room-closed", { code: error.code, matchCode: c.code, message: error.message });
        await socket.leave(`match:${c.code}`);
        publishSpectators(c.code);
        c.code = undefined; c.signature = ""; c.spectating = false;

      }
    }
    if (flags.directory && c.directoryWatching) {
      const directory = await listLobbies(pool, c.actor);
      const signature = JSON.stringify(directory);
      if (signature !== c.directory) { socket.emit("lobbies", directory); c.directory = signature; }
    }
    if (flags.matches && c.directoryWatching) {
      const matches = await listMatches(pool, c.actor);
      const signature = JSON.stringify(matches);
      if (signature !== c.matches) { socket.emit("matches", matches); c.matches = signature; }
    }
    if (flags.invitations && c.actor) {
      const invitations = await readLobbyInvitations(pool, c.actor);
      const signature = JSON.stringify(invitations);
      if (signature !== c.invitations) { socket.emit("invitations", invitations); c.invitations = signature; }
    }
  }
  function schedule(socket: LiveSocket, flags: Refresh) {
    const c = socket.data;
    for (const key of Object.keys(flags) as (keyof Refresh)[]) if (flags[key]) c.pending[key] = true;
    if (c.refreshQueued || !Object.keys(c.pending).length) return;
    c.refreshQueued = true;
    enqueue(socket, "refresh", async () => {
      const pending = c.pending;
      c.pending = {}; c.refreshQueued = false;
      await refresh(socket, pending);
    });
  }
  function changed(payload: string | undefined) {
    if (stopping) return;
    const event = matchNotificationSchema.safeParse((() => { try { return JSON.parse(payload ?? ""); } catch { return null; } })());
    if (!event.success) { app.log.error("Invalid match notification"); return; }
    if (event.data.kind === "equipped-hat" && io.sockets.adapter.rooms.has(onlineRoom)) {
      void track("online-directory", (onlineDirectory ?? Promise.resolve()).then(async () => { await syncOnlineUsers(); }).catch(error => app.log.error(error)));
    }
    const notice = event.data.kind === "lobby-closed" ? event.data : null;
    for (const socket of io.sockets.sockets.values()) {
      const live = socket as LiveSocket;
      schedule(live, notificationRefresh(event.data, live.data));
      if (notice && live.data.actor === notice.userId) enqueue(live, "lobby-closed", async () => {
        await authorize(live.data);
        live.emit("lobby-closed", { code: notice.code, reason: notice.reason });
      });
    }
    // Offline accounts receive a push; anyone with an open page already gets
    // the in-app cue and never a duplicate OS notification.
    if (event.data.kind === "room" && options.push) {
      const online = (userId: string) => [...io.sockets.sockets.values()].some(socket => (socket as LiveSocket).data.actor === userId);
      void options.push.dispatchTurn(event.data.code, online).catch(error => app.log.error(error));
    }
  }
  // LISTEN is a wake-up signal, never a source of game state or secret cards.
  // A reconnect performs a complete authorized refresh to recover missed signals.
  function ensureListener(): Promise<void> {
    return listening ??= (async () => {
      const client = await pool.connect();
      const lost = () => {
        if (listener !== client) return;
        listener = undefined; listening = undefined; client.release(true);
        for (const socket of io.sockets.sockets.values()) socket.conn.close();
      };
      client.on("error", lost);
      client.on("end", lost);
      client.on("notification", message => {
        if (stopping) return;
        if (message.channel === "croebet_matches") changed(message.payload);
        if (message.channel === "croebet_chat") for (const raw of io.sockets.sockets.values()) {
          const socket = raw as LiveSocket;
          if (socket.data.actor) enqueue(socket, "chat:changed", async () => { await authorize(socket.data); socket.emit("chat:changed"); });
        }
      });
      try { await client.query("LISTEN croebet_matches"); await client.query("LISTEN croebet_chat"); listener = client; }
      catch (error) { client.release(true); throw error; }
    })().catch(error => { listening = undefined; throw error; });
  }
  io.use((socket, next) => {
    if (stopping) return next(new Error("Server restarting"));
    void track("handshake", (async () => {
      await ensureListener();
      const cookies = app.parseCookie(socket.request.headers.cookie ?? "");
      const token = cookies[options.sessionName];
      if (token && (!/^[A-Za-z0-9_-]{43}$/.test(token) || !validCsrf(options.csrfSecret, cookies[options.csrfName], token, socket.handshake.auth.csrf)))
        throw new MatchError("UNAUTHENTICATED", 401, "Atualize a página e entre novamente.");
      const result = token ? await pool.query<{ user_id: string; display_name: string }>(
        "select s.user_id, u.display_name from sessions s join users u on u.id=s.user_id where s.token_hash=$1", [tokenHash(token)]) : {rows: []};
      if (token && !result.rows[0]) throw new MatchError("UNAUTHENTICATED", 401, "Entre novamente.");
      const address = clientAddress(socket.handshake.address, socket.request.headers["cf-connecting-ip"], options.environment === "production" && options.trustCloudflareProxy === true);
      const data: Connection = { address, visitorId: z.uuid().safeParse(socket.handshake.auth.visitorId).success ? socket.handshake.auth.visitorId : socket.id, actor: result.rows[0]?.user_id ?? null, displayName: result.rows[0]?.display_name, session: token ? tokenHash(token) : "", version: 0, signature: "", directory: "", invitations: "", matches: "", personal: "", personalCodes: new Set(), watching: false, directoryWatching: false, pending: {}, refreshQueued: false, tail: Promise.resolve(), presence: new Map() };
      await authorize(data);
      if (stopping) throw new Error("Server restarting");
      if (io.sockets.sockets.size >= (options.maxConnections ?? 200) || [...io.sockets.sockets.values()].filter(s => (data.actor ? s.data.actor === data.actor : !s.data.actor && s.data.address === data.address)).length >= 6)
        throw new MatchError("CONNECTION_LIMIT", 429, "Muitas conexões abertas.");
      socket.data = data; next();
    })().catch(error => {
      const reply = errorReply(error);
      next(Object.assign(new Error(reply.ok ? "Conexão indisponível." : reply.error.message), { data: reply }));
    }));
  });
  io.on("connection", raw => {
    const socket = raw as LiveSocket;
    if (socket.data.actor) void socket.join(`user:${socket.data.actor}`);
    schedule(socket, { invitations: true, presence: true, personal: true });
    enqueue(socket, "online-count", async () => { await sendOnlineCount(socket); });
    socket.on("watch-online-users", () => {
      enqueue(socket, "watch-online-users", async () => {
        if (socket.rooms.has(onlineRoom)) return;
        await authorize(socket.data);
        await socket.join(onlineRoom);
        socket.emit("online-visitors", visitorCount());
        const previous = onlineSignature;
        const items = await syncOnlineUsers();
        if (previous === onlineSignature) socket.emit("online-users", items);
      });
    });
    socket.on("watch", (value: unknown, ack: (reply: RealtimeReply) => void) => {
      if (typeof ack !== "function") return;
      enqueue(socket, "watch", async () => {
        try {
          await authorize(socket.data);
          if (!allowWatch(socket.data.actor ?? socket.data.address)) throw new MatchError("RATE_LIMIT", 429, "Muitas alterações de sala. Reconectando em até um minuto.");
          const input = matchWatchSchema.parse(value);
          const initial = input.active && input.code ? await getRoomSync(pool, socket.data.actor, input.code, input.afterVersion, socket.data.session) : null;
          const previousCode = socket.data.code;
          if (previousCode && previousCode !== initial?.room.code) {
            await socket.leave(`match:${previousCode}`);
            publishSpectators(previousCode);
          }
          socket.data.spectating = false;
          socket.data.spectatorSignature = undefined;
          socket.data.code = input.active ? input.code : undefined; socket.data.version = input.afterVersion; socket.data.signature = ""; socket.data.watching = input.active; socket.data.directoryWatching = input.active && input.directory;
          // A new subscriber has no snapshot, even when the shared transport
          // already delivered this directory to a previously mounted screen.
          socket.data.directory = ""; socket.data.matches = "";
          if (initial) {
            await socket.join(`match:${initial.room.code}`);
          }
          await refresh(socket, { room: true, directory: true, matches: true, presence: true, personal: true });
          ack({ ok: true, data: { ok: true } });
        } catch (error) { ack(errorReply(error)); }
      });
    });
    socket.on("request", (value: unknown, ack: (reply: RealtimeReply) => void) => {
      if (typeof ack !== "function") return;
      enqueue(socket, "request", async () => {
        try {
          await authorize(socket.data);
          if (!socket.data.actor) throw new MatchError("UNAUTHENTICATED", 401, "Entre para jogar.");
          const request = realtimeRequestSchema.parse(value);
          if (!await options.limit(`matches:${socket.data.actor}`, 1200)) throw new MatchError("RATE_LIMIT", 429, "Muitas ações. Aguarde e tente novamente.");
          if ((request.type === "invite" || request.type === "rematch") && !await options.limit(`invitations:${socket.data.actor}`, 30)) throw new MatchError("RATE_LIMIT", 429, "Muitos convites. Aguarde antes de enviar outros.");
          const data = await applyRealtimeRequest(pool, socket.data.actor, socket.data.session, request);
          if (request.type === "presence" && "onlineCount" in data) {
            const changed = onlineCount !== data.onlineCount + visitorCount();
            publishOnlineCount(data.onlineCount);
            if (changed && io.sockets.adapter.rooms.has(onlineRoom)) {
              await syncOnlineUsers().catch(error => app.log.error(error));
            }
          }
          // Every player, including the sender, receives committed frames here.
          // The acknowledgement is a receipt; it is not a second presentation path.
          let flags: Refresh = { room: true, directory: true, matches: true, presence: true, personal: true };
          if (request.type === "command") flags = { room: true };
          else if (request.type === "presence") flags = {};
          else if (["invite", "decline", "update"].includes(request.type)) flags = { room: true, directory: true };
          await refresh(socket, flags);
          ack({ ok: true, data });
        } catch (error) { ack(errorReply(error)); }
      });
    });
    socket.on("disconnect", () => {
      void track("disconnect-online-count", sendOnlineCount(socket).catch(error => app.log.error(error)));
      if (socket.data.code) publishSpectators(socket.data.code);
      void track("disconnect-presence", socket.data.tail.finally(async () => {
        await pool.query("delete from match_presence where id=any($1::uuid[])", [[...socket.data.presence.values()]]);
      }).catch(error => app.log.error(error)));
    });
  });
  const timer = setInterval(() => {
    if (stopping || maintenance) return;
    maintenance = (async () => {
      await pool.query("update match_presence set expires_at=clock_timestamp()+interval '30 seconds' where id=any($1::uuid[])", [[...io.sockets.sockets.values()].flatMap(s => [...(s as LiveSocket).data.presence.values()])]);
      await pool.query("delete from match_presence where expires_at<=clock_timestamp()");
      await pool.query("delete from user_presence where expires_at<=clock_timestamp()");
      await pool.query("delete from game_match_invitations where expires_at<=clock_timestamp()");
      await maintainLobbies(pool);
      if (io.sockets.adapter.rooms.has(onlineRoom)) await syncOnlineUsers();
      else publishOnlineCount(await readOnlineCount(pool));
      // Lease/invitation deletions notify affected subscribers; expiry only reauthorizes.
      for (const socket of io.sockets.sockets.values()) schedule(socket as LiveSocket, { auth: true });
    })().catch(error => { app.log.error(error); for (const socket of io.sockets.sockets.values()) socket.conn.close(); }).finally(() => { maintenance = undefined; });
  }, 15000);
  timer.unref();
  app.addHook("preClose", async () => {
    stopping = true; clearInterval(timer);
    let stage = "socket.io.close";
    const logDrain = () => app.log.info({
      stage, transports: io.engine.clientsCount, sockets: io.sockets.sockets.size,
      workCount: pendingWork.size,
      work: [...pendingWork.values()].slice(0, 20).map(({ kind, started }) => ({kind, elapsedMs: Date.now()-started})),
      maintenance: !!maintenance, listening: !!listener,
    }, "Drenagem realtime");
    logDrain();
    const progress = setInterval(logDrain, 5000).unref();
    try {
      // Transport closure triggers normal client reconnection.
      for (const socket of io.sockets.sockets.values()) socket.conn.close();
      await io.close();
      stage = "accepted-work";
      logDrain();
      // Includes disconnected clients and handshakes that are still acquiring LISTEN.
      await Promise.allSettled(pendingWork.keys());
      await maintenance;
      stage = "postgres-unlisten";
      if (listener) {
        const client = listener;
        listener = undefined;
        let destroy = true;
        try { await client.query("UNLISTEN *"); destroy = false; }
        catch { app.log.warn("Falha ao remover o LISTEN durante a drenagem."); }
        finally { client.release(destroy); }
      }
      stage = "complete";
      logDrain();
    } finally { clearInterval(progress); }
  });
}
