"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

export const actionBarPositions = [
  { id: "left", label: "Esquerda" },
  { id: "center", label: "Centro" },
  { id: "right", label: "Direita" },
] as const;
export const gameShortcutKeys = ["Enter", "Escape", "Space", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", ..."0123456789"];
const positionKey = "croebet:game-action-bar:position";
const changeEvent = "croebet:game-action-bar";
const volatilePreferences = new Map<string, string>();

type Position = (typeof actionBarPositions)[number]["id"];
type GameShortcut = { id: string; label: string; defaultKey?: string; run?: () => void };

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changeEvent, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(changeEvent, notify);
  };
}

function read(key: string) {
  try { return volatilePreferences.get(key) ?? localStorage.getItem(key); }
  catch { return volatilePreferences.get(key) ?? null; }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    volatilePreferences.delete(key);
  } catch {
    volatilePreferences.set(key, value);
  }
  window.dispatchEvent(new Event(changeEvent));
}

function parseShortcuts(value: string | null): Record<string, unknown> {
  try {
    const parsed: unknown = value && JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {}
  return {};
}

export function shortcutLabel(key: string) {
  if (key === "Escape") return "Esc";
  if (key === "Space") return "Espaço";
  return key;
}

export function useGameActionBar(game: string, actions: readonly GameShortcut[]) {
  const shortcutsKey = `croebet:game-action-bar:shortcuts:${game}`;
  const storedPosition = useSyncExternalStore(subscribe, () => read(positionKey), () => null);
  const storedShortcuts = useSyncExternalStore(subscribe, () => read(shortcutsKey), () => null);
  const position = storedPosition === "left" || storedPosition === "right" ? storedPosition : "center";
  const preferences = parseShortcuts(storedShortcuts);
  const assigned = new Set<string>();
  const shortcuts = actions.map(action => {
    const override = preferences[action.id];
    const preferred = override === "" || (typeof override === "string" && gameShortcutKeys.includes(override))
      ? override : action.defaultKey;
    const key = preferred && !assigned.has(preferred) ? preferred : undefined;
    if (key) assigned.add(key);
    return { ...action, key };
  });

  const active = useRef(shortcuts);
  useLayoutEffect(() => { active.current = shortcuts; });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.visibilityState === "hidden") return;
      const key = event.key === " " ? "Space" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
      if (key === "Escape" && document.fullscreenElement) return;
      const run = active.current.find(shortcut => shortcut.key === key)?.run;
      if (!run) return;
      const target = event.target;
      if (target instanceof Element) {
        if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
        if ((key === "Enter" || key === "Space") && target.closest('button, a, [role="button"], [role="slider"], summary')) return;
      }
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      event.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return {
    position,
    setPosition: (value: Position) => save(positionKey, value),
    shortcuts,
    setShortcut: (id: string, key: string) => {
      if (key && shortcuts.some(shortcut => shortcut.id !== id && shortcut.key === key)) return;
      save(shortcutsKey, JSON.stringify({ ...preferences, [id]: key }));
    },
    resetShortcuts: () => save(shortcutsKey, "{}"),
  };
}
