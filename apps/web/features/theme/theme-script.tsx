"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useRef } from "react";

const bootstrapTheme = `(() => {
  let theme = 'system';
  try {
    const saved = localStorage.getItem('croebet:theme');
    if (saved === 'light' || saved === 'dark' || saved === 'dark-contrast') theme = saved;
  } catch {
    // Fall back to the browser preference when storage is unavailable.
  }
  const root = document.documentElement;
  root.dataset.themePreference = theme;
  root.dataset.theme = theme === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;
})();`;

export function ThemeScript() {
  const inserted = useRef(false);

  // Emit the script into the initial HTML without mounting a script in React.
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script id="croebet-theme" dangerouslySetInnerHTML={{ __html: bootstrapTheme }} />;
  });

  return null;
}
