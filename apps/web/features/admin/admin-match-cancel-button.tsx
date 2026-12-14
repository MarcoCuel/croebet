"use client";

import { useState } from "react";
import { commandResultSchema, type MatchHistoryItem } from "@croebet/shared";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { managementRequest } from "./management-api";

export function AdminMatchCancelButton({ gameId, match, onCancelled, compact = false, className }: {
  gameId: string;
  match: Pick<MatchHistoryItem, "id" | "code" | "entryAmount">;
  onCancelled?: () => void;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  async function cancelMatch() {
    if (pending) return;
    setPending(true);
    try {
      await managementRequest(`/admin/games/${gameId}/matches/${match.id}/cancel`, commandResultSchema, "POST", {});
      setOpen(false);
      setCancelled(true);
      toast.success("Partida cancelada.");
      onCancelled?.();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Não foi possível cancelar a partida.");
    } finally {
      setPending(false);
    }
  }

  if (cancelled) return null;
  return <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
    <DialogTrigger asChild>
      <Button className={className} variant={compact ? "ghost" : "outline"} size={compact ? "icon" : "sm"}
        aria-label="Cancelar partida" title={compact ? "Cancelar partida" : undefined}>
        {compact ? <Ban className="size-4" aria-hidden="true" /> : "Cancelar partida"}
      </Button>
    </DialogTrigger>
    <DialogContent>
      <DialogTitle>Cancelar partida?</DialogTitle>
      <DialogDescription>
        A partida #{match.code} será encerrada para todos, sem vencedor. O replay será preservado.
        {match.entryAmount > 0 && " As entradas em Croins serão devolvidas."}
      </DialogDescription>
      <div className="flex flex-wrap justify-end gap-3">
        <DialogClose asChild><Button variant="outline" disabled={pending}>Voltar</Button></DialogClose>
        <Button variant="destructive" loading={pending} disabled={pending} onClick={() => void cancelMatch()}>Confirmar cancelamento</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
