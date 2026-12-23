"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { GameRoom } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { GameResult, GameResultActions, type GameResultSummary } from "./game-result";
import { gameUrl } from "./game-url";

export function MatchResult({ room, result, onReplay }: {
  onReplay: () => void;
  room: Exclude<GameRoom, { status: "lobby" }>;
  result: GameResultSummary;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"waiting" | "open" | "closed">(room.game === "dixit" || room.game === "love-letter" ? "waiting" : "open");
  useEffect(() => {
    if (dialog !== "waiting" || room.status !== "finished") return;
    const timer = window.setTimeout(() => setDialog(current => current === "waiting" ? "open" : current), room.game === "love-letter" ? 1500 : 10_000);
    return () => window.clearTimeout(timer);
  }, [dialog, room.status, room.game]);
  if (room.status !== "finished") return null;
  return <Dialog open={dialog === "open"} onOpenChange={open => setDialog(open ? "open" : "closed")}>
      <DialogTrigger asChild><Button>Ver resultado</Button></DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[min(36rem,calc(100%-2rem))] overflow-visible"
        data-lenis-prevent
        footer={<GameResultActions match={room} leaving={false} onReplay={onReplay} onBackToLobby={() => router.push(gameUrl(room.game, { development: room.development }), { scroll: false })} />}
      >
        <GameResult result={result} match={room} />
      </DialogContent>
    </Dialog>;
}
