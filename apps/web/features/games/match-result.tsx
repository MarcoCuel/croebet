"use client";

import { useRouter } from "next/navigation";
import type { GameRoom } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { GameResult, GameResultActions, type GameResultSummary } from "./game-result";
import { gameUrl } from "./game-url";
import { useResultDialog } from "./use-result-dialog";

export function MatchResult({ room, result, onReplay, paused = false }: {
  onReplay?: () => void;
  room: Exclude<GameRoom, { status: "lobby" }>;
  result: GameResultSummary;
  paused?: boolean;
}) {
  const router = useRouter();
  const dialog = useResultDialog(room.game, room.id, room.status === "finished", !paused);
  if (room.status !== "finished") return null;
  return <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild><Button>Ver resultado</Button></DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[min(36rem,calc(100%-2rem))] overflow-visible"
        data-lenis-prevent
        footer={onReplay && <GameResultActions match={room} leaving={false} onReplay={onReplay} onBackToLobby={() => router.push(gameUrl(room.game, { development: room.development }), { scroll: false })} />}
      >
        <GameResult result={result} match={room} />
      </DialogContent>
    </Dialog>;
}
