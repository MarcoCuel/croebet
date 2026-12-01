"use client";

import { useState, useSyncExternalStore } from "react";

const preferenceEvent = "croebet:game-flag";

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(preferenceEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(preferenceEvent, notify);
  };
}

// Preferência booleana da mesa: servidor e hidratação começam no padrão, o
// valor salvo no navegador assume em seguida e o ajuste continua válido quando
// o armazenamento local está indisponível.
export function useStoredFlag(key: string, initial: boolean) {
  const [fallback, setFallback] = useState<boolean | null>(null);
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const saved = localStorage.getItem(key);
        return saved === null ? initial : saved === "true";
      } catch { return initial; }
    },
    () => initial,
  );
  const value = fallback ?? stored;
  return [value, (next: boolean) => {
    try {
      localStorage.setItem(key, String(next));
      setFallback(null);
      window.dispatchEvent(new Event(preferenceEvent));
    } catch {
      setFallback(next);
    }
  }] as const;
}
