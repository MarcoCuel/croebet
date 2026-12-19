import { useEffect, useState } from "react";
import type { LoveView } from "@croebet/shared";
import { loveSpeech, type LoveSpeech } from "./speech";

export function useLoveSpeech(view: LoveView, version: number, scope: string) {
  const [snapshot, setSnapshot] = useState(() => ({ view, version, scope, lines: [] as LoveSpeech[] }));
  if (snapshot.view !== view || snapshot.version !== version || snapshot.scope !== scope) {
    const same = snapshot.scope === scope && snapshot.version === version;
    const contiguous = snapshot.scope === scope && version === snapshot.version + 1;
    setSnapshot({ view, version, scope, lines: same ? snapshot.lines : contiguous ? loveSpeech(snapshot.view, view) : [] });
  }
  const [progress, setProgress] = useState(() => ({ lines: snapshot.lines, count: 1 }));
  if (progress.lines !== snapshot.lines) setProgress({ lines: snapshot.lines, count: 1 });
  useEffect(() => {
    const lines = snapshot.lines;
    if (!lines.length) return;
    const show = (count: number) => setProgress(current => current.lines === lines ? { lines, count } : current);
    let dismissed = false;
    const dismiss = () => { dismissed = true; show(0); };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timers = lines.slice(1).map((_, index) => window.setTimeout(() => { if (!dismissed) show(index + 2); }, reduced.matches ? 0 : (index + 1) * 600));
    timers.push(window.setTimeout(dismiss, 2800));
    const hide = () => { if (document.hidden) dismiss(); };
    const skip = () => { if (reduced.matches && !dismissed) show(lines.length); };
    document.addEventListener("visibilitychange", hide);
    reduced.addEventListener("change", skip);
    return () => {
      timers.forEach(window.clearTimeout);
      document.removeEventListener("visibilitychange", hide);
      reduced.removeEventListener("change", skip);
    };
  }, [snapshot.lines]);
  return snapshot.lines.slice(0, progress.count);
}
