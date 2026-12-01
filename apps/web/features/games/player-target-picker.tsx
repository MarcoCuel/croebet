"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GameActionPlayer } from "./game-action-bar";
import { matchingTargets, targetQuery, type TargetPlayer } from "./player-target-search";
import { readShortcut } from "./use-game-action-bar";

export type PlayerTargetSelection = {
  seats: readonly number[];
  selected: number | null;
  choose: (seat: number) => void;
};

export function PlayerTargetButton({ label, title = label, selected, className, onChoose, children }: {
  label: string;
  title?: string;
  selected: boolean;
  className?: string;
  onChoose: () => void;
  children?: ReactNode;
}) {
  return <Button variant="flat" aria-label={label} title={title} onClick={onChoose} className={cn(
    "absolute inset-0 z-10 size-full min-h-0 rounded-panel border hover:border-secondary hover:bg-secondary/10 focus-visible:border-secondary",
    selected ? "border-secondary bg-secondary/10" : "border-field-border",
    className,
  )}>{children}</Button>;
}

export function TargetPicker({ status, playerCount, targets, selected, onPreview, onConfirm, cancelShortcut }: {
  status: ReactNode;
  cancelShortcut?: string;
  playerCount: number;
  targets: readonly TargetPlayer[];
  selected: number | null;
  onPreview: (seat: number | null) => void;
  onConfirm: (seat: number) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = matchingTargets(query, targets);
  const preview = matches.find(target => target.seat === selected);
  const hint = preview ? <>#{preview.seat + 1} · <GameActionPlayer profile={preview} />{preview.username && matches.length > 1 && ` (@${preview.username})`}</>
    : matches.length > 1 ? `${matches.length} alvos · ↑ ↓` : "Sem alvo disponível";

  function update(value: string) {
    const nextQuery = targetQuery(value, playerCount);
    const candidates = matchingTargets(nextQuery, targets);
    setQuery(nextQuery);
    onPreview(candidates.length === 1 ? candidates[0].seat : null);
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || document.hidden) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]')) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
    const { key } = event;
    if (cancelShortcut && readShortcut(event) === cancelShortcut) return;
    if (/^[\p{L}\p{M}\p{N}@]$/u.test(key) || (query && /^[ ._'’-]$/u.test(key))) {
      if (!event.repeat) update(query + key);
    } else if (!query) {
      return;
    } else if (key === "Escape" || key === "Tab") {
      update("");
      if (key === "Tab") return;
    } else if (key === "Backspace") {
      update([...query].slice(0, -1).join(""));
    } else if (key === "Enter") {
      if (preview && !event.repeat) onConfirm(preview.seat);
    } else if ((key === "ArrowDown" || key === "ArrowUp") && matches.length) {
      const index = matches.findIndex(target => target.seat === selected);
      const next = index < 0 ? (key === "ArrowDown" ? 0 : matches.length - 1)
        : (index + (key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      onPreview(matches[next].seat);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  });

  useEffect(() => {
    // Consume a search confirmation before a focused player button handles Enter.
    const onKeyDown = (event: KeyboardEvent) => handleKey(event);
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  if (!query) return <>{status}<span className="sr-only"> Digite o número ou nome do jogador. Enter confirma.</span></>;
  const showQuery = !preview || query !== String(preview.seat + 1);
  return <span data-target-query className="tabular-nums">
    {showQuery && <><span className="text-secondary">{query}</span> · </>}{hint}
  </span>;
}
