"use client";

import type { GameRoom } from "@croebet/shared";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { GameResult, GameResultActions, type GameResultSummary } from "./game-result";
import { useResultDialog } from "./use-result-dialog";

export function MatchResult({ room, result, onReplay, onBackToLobby, paused = false }: {
  onReplay?: () => void;
  onBackToLobby?: () => void;
  room: Exclude<GameRoom, { status: "lobby" }>;
  result?: GameResultSummary;
  paused?: boolean;
}) {
  const abandoned = room.status === "abandoned";
  const finished = room.status === "finished" && !!result;
  const ready = abandoned || finished;
  const dialog = useResultDialog(room.game, room.id, ready, !paused);
  if (!ready) return null;
  return <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild><Button>{abandoned ? "Ver encerramento" : "Ver resultado"}</Button></DialogTrigger>
      <DialogContent
        className="max-h-[85dvh] w-[min(36rem,calc(100%-2rem))] overflow-visible"
        data-lenis-prevent
        footer={onBackToLobby && (finished && onReplay
          ? <GameResultActions match={room} leaving={false} onReplay={onReplay} onBackToLobby={onBackToLobby} />
          : <Button variant="secondary" className="w-full" onClick={onBackToLobby}><ChevronLeft className="size-5" aria-hidden="true" />Voltar ao lobby</Button>)}
      >
        {finished ? <GameResult result={result} match={room} /> : <>
          <DialogTitle>Partida cancelada</DialogTitle>
          <DialogDescription>{room.development ? "O teste foi encerrado sem vencedor." : "A partida foi encerrada sem vencedor."}
            {room.settlement === "refunded" && " As entradas foram devolvidas."}
          </DialogDescription>
        </>}
      </DialogContent>
    </Dialog>;
}
