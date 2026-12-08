"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type Theme = "light" | "dark" | "dark-contrast" | "system";

type ResolvedTheme = "light" | "dark";

type ThemeSnapshot =
  | "light"
  | "dark"
  | "dark-contrast"
  | "system-light"
  | "system-dark";

const storageKey = "croebet:theme";
const changeEvent = "croebet:theme-change";
const mediaQuery = "(prefers-color-scheme: dark)";

let volatileTheme: Theme | null = null;

function readTheme(): Theme {
  if (volatileTheme !== null) return volatileTheme;

  try {
    const value = localStorage.getItem(storageKey);

    if (
      value === "light" ||
      value === "dark" ||
      value === "dark-contrast" ||
      value === "system"
    ) {
      return value;
    }

    return "system";
  } catch {}

  const current = document.documentElement.dataset.themePreference;

  return current === "light" ||
    current === "dark" ||
    current === "dark-contrast"
    ? current
    : "system";
}

function readSnapshot(): ThemeSnapshot {
  const theme = readTheme();

  if (theme !== "system") return theme;

  return window.matchMedia(mediaQuery).matches
    ? "system-dark"
    : "system-light";
}

function readServerSnapshot(): ThemeSnapshot {
  return "system-dark";
}

function syncThemeColor() {
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );

  if (!meta || !document.body) return;

  const color = getComputedStyle(document.body).backgroundColor;

  const canvas = document.createElement("canvas");

  canvas.width = 1;
  canvas.height = 1;

  const context = canvas.getContext("2d");

  if (!context) return;

  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);

  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;

  if (a !== 255) return;

  const hex = `#${[r, g, b]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;

  if (meta.content !== hex) {
    meta.content = hex;
  }
}

function applyTheme() {
  const theme = readTheme();

  const resolved =
    theme === "system"
      ? window.matchMedia(mediaQuery).matches
        ? "dark"
        : "light"
      : theme;

  const root = document.documentElement;

  root.dataset.themePreference = theme;
  root.dataset.theme = resolved;

  syncThemeColor();
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia(mediaQuery);

  const update = () => {
    applyTheme();
    onChange();
  };

  update();

  media.addEventListener("change", update);
  window.addEventListener("storage", update);
  window.addEventListener(changeEvent, update);

  return () => {
    media.removeEventListener("change", update);
    window.removeEventListener("storage", update);
    window.removeEventListener(changeEvent, update);
  };
}

function setTheme(theme: Theme) {
  document.documentElement.dataset.themePreference = theme;

  try {
    localStorage.setItem(storageKey, theme);
    volatileTheme = null;
  } catch {
    volatileTheme = theme;
  }

  window.dispatchEvent(new Event(changeEvent));
}

const ThemeContext = createContext<{
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: Theme) => void;
} | null>(null);

export function ThemeProvider({
  children,
}: {
  children: ReactNode;
}) {
  const snapshot = useSyncExternalStore(
    subscribe,
    readSnapshot,
    readServerSnapshot,
  );

  const theme: Theme =
    snapshot === "system-light" || snapshot === "system-dark"
      ? "system"
      : snapshot;

  const resolvedTheme: ResolvedTheme =
    snapshot === "light" || snapshot === "system-light"
      ? "light"
      : "dark";

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme, setTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme requires ThemeProvider");
  }

  return context;
}