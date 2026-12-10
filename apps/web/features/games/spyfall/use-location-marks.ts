"use client";

import { useState, useSyncExternalStore } from "react";

const marksEvent = "croebet:spyfall-location-marks";

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(marksEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(marksEvent, notify);
  };
}

function readStored(key: string | undefined) {
  try { return key ? window.localStorage.getItem(key) : null; }
  catch { return null; }
}

function parseMarks(value: string | null): string[] {
  if (!value) return [];
  try {
    const items: unknown = JSON.parse(value);
    return Array.isArray(items) ? items.filter((item): item is string => typeof item === "string") : [];
  } catch { return []; }
}

export function useLocationMarks(key?: string) {
  const [fallback, setFallback] = useState<Record<string, string[] | undefined>>({});
  const saved = useSyncExternalStore(subscribe, () => readStored(key), () => null);
  const marked = key ? fallback[key] ?? parseMarks(saved) : [];

  function toggle(location: string) {
    if (!key) return;
    const current = fallback[key] ?? parseMarks(readStored(key));
    const next = current.includes(location) ? current.filter(name => name !== location) : [...current, location];
    try {
      if (next.length) window.localStorage.setItem(key, JSON.stringify(next));
      else window.localStorage.removeItem(key);
      if (fallback[key]) setFallback(previous => ({ ...previous, [key]: undefined }));
      window.dispatchEvent(new Event(marksEvent));
    } catch { setFallback(previous => ({ ...previous, [key]: next })); }
  }

  return { marked, toggle };
}
