"use client";
import { personalMatchesSchema, type PersonalMatches } from "@croebet/shared";
import { io, type Socket } from "socket.io-client";
import { randomUUID } from "./uuid.ts";
import { permanentRealtimeFailure, type RealtimeFailure } from "./realtime-errors.ts";

let socket: Socket | undefined;
let users = 0;
let identity: string | null | undefined;
let personalMatches: PersonalMatches | undefined;
let connecting: Socket | undefined;
let connectController: AbortController | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 300;
let retryAttempts = 0;
const RETRY_NOTICE_ATTEMPTS = 20;
const failureListeners = new Set<(failure: RealtimeFailure) => void>();
const retained = (connection: Socket) => socket === connection && users > 0;

export function subscribeRealtimeFailure(listener: (failure: RealtimeFailure) => void) {
  failureListeners.add(listener);
  return () => { failureListeners.delete(listener); };
}

function fail(failure: RealtimeFailure) {
  for (const listener of failureListeners) {
    try { listener(failure); } catch { /* A UI listener must not break reconnection. */ }
  }
}

function stop(connection: Socket) {
  clearTimeout(retryTimer); retryTimer = undefined;
  connectController?.abort(); connectController = undefined;
  if (connecting === connection) connecting = undefined;
}

function retry(connection: Socket) {
  if (!retained(connection) || retryTimer) return;
  if (retryAttempts === RETRY_NOTICE_ATTEMPTS) {
    fail({ code: "UNAVAILABLE", message: "Não foi possível conectar em tempo real. Continuaremos tentando reconectar sua mesa." });
  }
  retryAttempts++;
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    void connect(connection);
  }, retryDelay);
  retryDelay = Math.min(retryDelay * 2, 3000);
}
async function connect(connection: Socket) {
  if (!retained(connection) || connection.connected || connecting === connection) return;
  connecting = connection;
  const controller = new AbortController();
  connectController = controller;
  try {
    // The nonce cookie must exist before the WebSocket HTTP upgrade, including on reconnect.
    const response = await fetch("/api/v1/auth/csrf", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
    if (!response.ok) throw new Error("CSRF unavailable");
    const data = await response.json();
    if (typeof data.token !== "string") throw new Error("CSRF unavailable");
    if (!retained(connection)) return;
    let visitorId: string;
    try {
      visitorId = localStorage.getItem("croebet:visitor") || randomUUID();
      localStorage.setItem("croebet:visitor", visitorId);
    } catch { visitorId = randomUUID(); }
    connection.auth = { csrf: data.token, visitorId };
    connection.connect();
  } catch {
    if (!controller.signal.aborted) retry(connection);
  } finally {
    if (connectController === controller) { connecting = undefined; connectController = undefined; }
  }
}
export function realtimeSocket(): Socket {
  if (!socket) {
    const connection = io({
      path: "/api/v1/realtime", addTrailingSlash: false, transports: ["websocket"],
      autoConnect: false, reconnection: false,
    });
    connection.on("personal-matches", (value: unknown) => {
      if (!identity) return;
      const result = personalMatchesSchema.safeParse(value);
      if (result.success) personalMatches = result.data;
    });
    connection.on("connect", () => { retryDelay = 300; retryAttempts = 0; });
    connection.on("connect_error", error => {
      const permanent = permanentRealtimeFailure(error);
      if (permanent) { stop(connection); fail(permanent); return; }
      retry(connection);
    });
    connection.on("disconnect", reason => {
      if (reason !== "io client disconnect" && reason !== "io server disconnect") retry(connection);
    });
    socket = connection;
  }
  return socket;
}
export function subscribePersonalMatches(userId: string, receive: (value: PersonalMatches) => void) {
  const connection = realtimeSocket();
  let delivered: PersonalMatches | undefined;
  function update() {
    if (socket !== connection || identity !== userId || !personalMatches || personalMatches === delivered) return;
    delivered = personalMatches;
    receive(delivered);
  }
  connection.on("personal-matches", update);
  update();
  return () => { connection.off("personal-matches", update); };
}

export function retainRealtimeSocket(userId: string | null) {
  const connection = realtimeSocket();
  const changed = identity !== undefined && identity !== userId;
  identity = userId;
  users++;
  if (changed) {
    personalMatches = undefined;
    stop(connection);
    retryAttempts = 0; retryDelay = 300;
    connection.disconnect();
  }
  // Session changes require a new handshake, including login while watching.
  if (users === 1 || changed) void connect(connection);
  return () => {
    if (--users === 0) {
      stop(connection);
      retryAttempts = 0; retryDelay = 300;
      socket = undefined; identity = undefined;
      personalMatches = undefined;
      connection.disconnect();
    }
  };
}
