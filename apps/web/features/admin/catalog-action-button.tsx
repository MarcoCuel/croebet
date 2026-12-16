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
  action?: "archive" | "restore" | "delete";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const { label, resource, back, deleted } = catalog[kind];
  const copy = {
    archive: {
      verb: "Arquivar", confirm: "Confirmar arquivamento",
      message: kind === "coupon" ? "Cupom arquivado." : "Conquista arquivada.",
      description: kind === "coupon" ? "deixará de aceitar resgates. O histórico e as movimentações em Croins serão preservados."
        : "sairá do progresso, da coleção e dos destaques de todos. O histórico será preservado.",
    },
    restore: {
      verb: "Reativar", confirm: "Confirmar reativação", message: "Conquista reativada.",
      description: "voltará a ser distribuída e reaparecerá na coleção de quem já ganhou.",
    },
    delete: {
      verb: "Excluir", confirm: "Confirmar exclusão", message: deleted,
      description: kind === "coupon" ? "será excluído definitivamente." : "será excluída definitivamente.",
    },
  }[action];
  const title = `${copy.verb} ${label}`;

  async function submit() {
    setPending(true);
    try {
      const command = action === "delete" ? "" : `/${action}`;
      await managementRequest(`/admin/${resource}/${item.id}${command}`, commandResultSchema, command ? "POST" : "DELETE", { version: item.version });
      toast.success(copy.message);
      setOpen(false);
      if (action !== "restore") router.replace(back);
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
      <DialogDescription>“{item.name}” {copy.description}</DialogDescription>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancelar</Button>
        <Button variant={action === "delete" ? "destructive" : "default"} loading={pending} disabled={pending} onClick={() => void submit()}>{copy.confirm}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
