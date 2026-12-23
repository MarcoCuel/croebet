import { useEffect, useState } from "react";
import type { GameId } from "@croebet/shared";

const defaultResultDelayMs = 1500;
const resultDelayByGame: Partial<Record<GameId, number>> = {};

export function useResultDialog(game: GameId, matchId: string | null, ready: boolean, autoOpen = true) {
  const [dialog, setDialog] = useState<{ matchId: string; open: boolean } | null>(null);
  const shown = matchId !== null && dialog?.matchId === matchId;

  useEffect(() => {
    if (!matchId || !ready || !autoOpen || shown) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        if (!document.hidden) setDialog(current => current?.matchId === matchId ? current : { matchId, open: true });
      }, resultDelayByGame[game] ?? defaultResultDelayMs);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      document.removeEventListener("visibilitychange", schedule);
      window.clearTimeout(timer);
    };
  }, [game, matchId, ready, autoOpen, shown]);

  return {
    shown,
    open: ready && shown && dialog.open,
    onOpenChange: (open: boolean) => {
      if (matchId && (!open || ready)) setDialog({ matchId, open });
    },
  };
}
