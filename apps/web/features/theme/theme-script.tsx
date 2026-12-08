"use client";

import { useServerInsertedHTML } from "next/navigation";
import { useRef } from "react";

const bootstrapTheme = `(() => {
  let theme = 'system';

  try {
    const saved = localStorage.getItem('croebet:theme');

    if (
      saved === 'light' ||
      saved === 'dark' ||
      saved === 'dark-contrast'
    ) {
      theme = saved;
    }
  } catch {}

  const root = document.documentElement;

  root.dataset.themePreference = theme;
  root.dataset.theme = theme === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme;

  function syncThemeColor() {
    const meta = document.querySelector('meta[name="theme-color"]');

    if (!meta || !document.body) return;

    const color = getComputedStyle(document.body).backgroundColor;

    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;

    const context = canvas.getContext('2d');

    if (!context) return;

    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);

    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;

    if (a !== 255) return;

    const hex = '#' + [r, g, b]
      .map(value => value.toString(16).padStart(2, '0'))
      .join('');

    if (meta.content !== hex) {
      meta.content = hex;
    }
  }

  syncThemeColor();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncThemeColor, {
      once: true
    });
  }
})();`;

export function ThemeScript() {
  const inserted = useRef(false);

  useServerInsertedHTML(() => {
    if (inserted.current) return null;

    inserted.current = true;

    return (
      <script
        id="croebet-theme"
        dangerouslySetInnerHTML={{ __html: bootstrapTheme }}
      />
    );
  });

  return null;
}