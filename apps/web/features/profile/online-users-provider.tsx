"use client";

import { onlineCountSchema, onlineUsersSchema, type OnlineUsers } from "@croebet/shared";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useSession } from "@/features/auth/session-context";
import { realtimeSocket, retainRealtimeSocket, subscribeRealtimeFailure } from "@/lib/realtime";

type Directory = { visitors: number; items: OnlineUsers | null; usernames: ReadonlySet<string>; unavailable: boolean };
const pending: Directory = { visitors: 0, items: null, usernames: new Set(), unavailable: false };
let directory = pending;
let watching = false;
const directoryListeners = new Set<() => void>();
const watchListeners = new Set<() => void>();

function publish(value: Directory) {
  directory = value;
  for (const listener of directoryListeners) listener();
}

function subscribeDirectory(listener: () => void) {
  directoryListeners.add(listener);
  if (!watching) {
    watching = true;
    for (const notify of watchListeners) notify();
  }
  return () => { directoryListeners.delete(listener); };
}

function subscribeWatch(listener: () => void) {
  watchListeners.add(listener);
  return () => { watchListeners.delete(listener); };
}

export function OnlineUsersProvider({ children }: { children: ReactNode }) {
  const { userId, sessionReady } = useSession();
  const enabled = useSyncExternalStore(subscribeWatch, () => watching, () => false);

  useEffect(() => {
    if (!enabled || !sessionReady) return;
    const socket = realtimeSocket();
    const watch = () => socket.emit("watch-online-users");
    const disconnect = () => publish({ ...pending, unavailable: true });
    const receive = (value: unknown) => {
      const result = onlineUsersSchema.safeParse(value);
      if (result.success) publish({
        visitors: directory.visitors,
        items: result.data,
        usernames: new Set(result.data.map(user => user.username.toLowerCase())),
        unavailable: false,
      });
    };
    const receiveVisitors = (value: unknown) => {
      const result = onlineCountSchema.safeParse(value);
      if (result.success) publish({ ...directory, visitors: result.data });
    };
    socket.on("online-visitors", receiveVisitors);
    socket.on("online-users", receive).on("connect", watch).on("disconnect", disconnect);
    const stop = subscribeRealtimeFailure(disconnect);
    const release = retainRealtimeSocket(userId);
    if (socket.connected) watch();
    return () => {
      socket.off("online-visitors", receiveVisitors);
      socket.off("online-users", receive).off("connect", watch).off("disconnect", disconnect);
      stop();
      release();
      publish(pending);
    };
  }, [sessionReady, userId, enabled]);

  return children;
}

export function useOnlineUsers() {
  return useSyncExternalStore(subscribeDirectory, () => directory, () => pending);
}

export function useUserOnline(username: string) {
  // Opponent labels in the 3D scene render in separate React roots.
  const key = username.toLowerCase();
  return useSyncExternalStore(subscribeDirectory, () => directory.usernames.has(key), () => false);
}
