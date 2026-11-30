"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { commandResultSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { managementRequest } from "./management-api";

export function DeleteAwardButton({ kind, award, disabled }: {
  kind: "achievement" | "emblem";
  award: { id: string; version: number; name: string };
  disabled: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const label = kind === "achievement" ? "conquista" : "emblema";
  const resource = kind === "achievement" ? "achievements" : "emblems";
  const back = kind === "achievement" ? "/admin/conquistas" : "/admin/conquistas?aba=emblemas";

  async function remove() {
    setPending(true);
    try {
      await managementRequest(`/admin/${resource}/${award.id}`, commandResultSchema, "DELETE", { version: award.version });
      toast.success(kind === "achievement" ? "Conquista excluída." : "Emblema excluído.");
      setOpen(false);
      router.replace(back);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir.");
    } finally {
      setPending(false);
    }
  }

  return <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
    <DialogTrigger asChild><Button variant="outline" disabled={disabled}>Excluir {label}</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>Excluir {label}?</DialogTitle>
      <DialogDescription>“{award.name}” será removido do catálogo. A exclusão só é possível enquanto não houver concessões registradas.</DialogDescription>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button variant="destructive" loading={pending} disabled={pending} onClick={() => void remove()}>Confirmar exclusão</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
