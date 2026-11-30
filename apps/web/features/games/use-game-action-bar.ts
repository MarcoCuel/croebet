"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

export const actionBarPositions = [
  { id: "left", label: "Esquerda" },
  { id: "center", label: "Centro" },
  { id: "right", label: "Direita" },
] as const;
const modifiers = ["Control", "Alt", "Shift", "Meta"] as const;
const ignoredKeys = new Set<string>([...modifiers, "AltGraph", "Tab", "Dead", "Unidentified", "Process"]);
const storedShortcut = /^(?:(?:Control|Alt|Shift|Meta)\+)*[^+\s]+$/u;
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

export function readShortcut(event: KeyboardEvent) {
  if (!event.key || ignoredKeys.has(event.key) || event.isComposing) return undefined;
  const key = event.key === " " ? "Space" : event.key === "+" ? "Plus" : event.key.length === 1 ? event.key.toUpperCase() : event.key;
  return [
    event.ctrlKey && "Control",
    event.altKey && "Alt",
    event.shiftKey && "Shift",
    event.metaKey && "Meta",
    key,
  ].filter(Boolean).join("+");
}

const shortcutLabels: Record<string, string> = {
  Alt: "Alt", Control: "Ctrl", Escape: "Esc", Meta: "Meta", Plus: "+", Shift: "Shift", Space: "Espaço",
};

export function shortcutLabel(shortcut: string) {
  return shortcut.split("+").map(key => shortcutLabels[key] ?? key).join(" + ");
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
    const preferred = override === "" || (typeof override === "string" && storedShortcut.test(override))
      ? override : action.defaultKey;
    const key = preferred && !assigned.has(preferred) ? preferred : undefined;
    if (key) assigned.add(key);
    return { ...action, key };
  });

  const active = useRef(shortcuts);
  useLayoutEffect(() => { active.current = shortcuts; });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || document.visibilityState === "hidden") return;
      const key = readShortcut(event);
      if (!key || (event.key === "Escape" && document.fullscreenElement)) return;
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
      if (key && shortcuts.some(shortcut => shortcut.id !== id && shortcut.key === key)) return false;
      save(shortcutsKey, JSON.stringify({ ...preferences, [id]: key }));
      return true;
    },
    resetShortcuts: () => save(shortcutsKey, "{}"),
  };
}
