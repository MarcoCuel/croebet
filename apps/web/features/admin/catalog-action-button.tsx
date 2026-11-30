"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { commandResultSchema } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { managementRequest } from "./management-api";

const catalog = {
  achievement: { label: "conquista", resource: "achievements", back: "/admin/conquistas", deleted: "Conquista excluída." },
  emblem: { label: "conquista", resource: "emblems", back: "/admin/conquistas", deleted: "Conquista excluída." },
  coupon: { label: "cupom", resource: "coupons", back: "/admin/cupons", deleted: "Cupom excluído." },
};

export function CatalogActionButton({ kind, item, disabled, action = "delete" }: {
  kind: keyof typeof catalog;
  item: { id: string; version: number; name: string };
  disabled: boolean;
  action?: "archive" | "delete";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const { label, resource, back, deleted } = catalog[kind];
  const archive = action === "archive";
  const title = `${archive ? "Arquivar" : "Excluir"} ${label}`;

  async function remove() {
    setPending(true);
    try {
      await managementRequest(`/admin/${resource}/${item.id}${archive ? "/archive" : ""}`, commandResultSchema, archive ? "POST" : "DELETE", { version: item.version });
      toast.success(archive ? (kind === "coupon" ? "Cupom arquivado." : "Conquista arquivada.") : deleted);
      setOpen(false);
      router.replace(back);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
    } finally {
      setPending(false);
    }
  }

  return <Dialog open={open} onOpenChange={value => { if (!pending) setOpen(value); }}>
    <DialogTrigger asChild><Button variant="outline" disabled={disabled}>{title}</Button></DialogTrigger>
    <DialogContent>
      <DialogTitle>{title}?</DialogTitle>
      <DialogDescription>“{item.name}” {archive
        ? kind === "coupon" ? "deixará de aceitar resgates. O histórico e os Croins distribuídos serão preservados."
          : "deixará de ser distribuída e continuará na coleção de quem já recebeu."
        : kind === "coupon" ? "será excluído definitivamente." : "será excluída definitivamente."}</DialogDescription>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button variant={archive ? "default" : "destructive"} loading={pending} disabled={pending} onClick={() => void remove()}>{archive ? "Confirmar arquivamento" : "Confirmar exclusão"}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
