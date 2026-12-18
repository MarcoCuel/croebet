"use client";

import { useState } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { adminShopItemSchema, shopCategoryLabels, shopItemWriteSchema, type AdminShopItem } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/features/auth/session-context";
import { ImagePicker } from "@/features/media/image-picker";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { HostHat } from "@/features/shop/host-hat";
import { Balance } from "@/features/wallet/balance";
import { managementRequest } from "./management-api";

export function AdminShop({ initial }: { initial: AdminShopItem[] }) {
  const [items, setItems] = useState(initial);
  const [editing, setEditing] = useState<AdminShopItem | "new" | null>(null);
  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}>Novo item</Button>
      </div>
      <Card className="p-0 sm:p-0">
        {items.length ? <ul className="divide-y divide-contrast/6">
          {items.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 p-4">
            <Image src={item.imageUrl} width={40} height={40} unoptimized alt="" className="size-10 shrink-0 object-contain" />
            <div className="min-w-0 flex-1">
              <p className="break-words font-medium">{item.name}</p>
              <p className="text-sm text-muted">{shopCategoryLabels[item.category]}</p>
            </div>
            <Badge variant="secondary">{item.active ? "À venda" : "Fora da loja"}</Badge>
            <Balance value={item.price} />
            <Button size="sm" variant="secondary" aria-label={`Editar ${item.name}`} onClick={() => setEditing(item)}>Editar</Button>
          </li>)}
        </ul> : <p className="p-4 text-sm text-muted">Nenhum item cadastrado.</p>}
      </Card>
      {editing && <ShopItemEditor
        key={editing === "new" ? editing : editing.id}
        item={editing === "new" ? undefined : editing}
        onClose={() => setEditing(null)}
        onSaved={item => {
          setItems(current => [...current.filter(existing => existing.id !== item.id), item].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
          setEditing(null);
        }}
      />}
    </div>
  );
}

function ShopItemEditor({ item, onClose, onSaved }: {
  item?: AdminShopItem; onClose: () => void; onSaved: (item: AdminShopItem) => void;
}) {
  const { avatar, displayName, username } = useSession();
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [active, setActive] = useState(item?.active ?? false);
  const [saving, setSaving] = useState(false);
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{item ? "Editar item" : "Novo item"}</DialogTitle>
      <form className="mt-5 grid gap-4" onSubmit={async event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (!imageUrl) return void toast.error("Escolha uma imagem da biblioteca.");
        const imageId = imageUrl.split("/").at(-1)?.replace(/\.webp$/, "");
        const input = shopItemWriteSchema.safeParse({ name: fields.get("name"), category: fields.get("category"), price: Number(fields.get("price")), imageId, active });
        if (!input.success) return void toast.error(input.error.issues[0].message);
        setSaving(true);
        try {
          const saved = item
            ? await managementRequest(`/admin/shop/${item.id}`, adminShopItemSchema, "PATCH", { ...input.data, version: item.version })
            : await managementRequest("/admin/shop", adminShopItemSchema, "POST", input.data);
          onSaved(saved);
          toast.success("Item salvo.");
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Não foi possível salvar o item.");
        } finally {
          setSaving(false);
        }
      }}>
        <Field>Nome<Input name="name" defaultValue={item?.name} maxLength={100} required disabled={saving} /></Field>
        <Field>Categoria<Select name="category" defaultValue={item?.category ?? "hat"} disabled={saving}>
          {Object.entries(shopCategoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select></Field>
        <Field>Preço em Croins<Input name="price" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={item?.price} required disabled={saving} /></Field>
        <div className="grid gap-2">
          <p className="text-sm font-semibold">Imagem</p>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <ImagePicker compact value={imageUrl} onChange={setImageUrl} disabled={saving} />
            {imageUrl && <div className="grid justify-items-center gap-2">
              <div className="relative size-14">
                <ProfileAvatar profile={{ name: displayName ?? "Host", avatarUrl: avatar, username }} className="size-14" />
                <HostHat imageUrl={imageUrl} decorative />
              </div>
              <span className="text-xs text-muted">Prévia no lobby</span>
            </div>}
          </div>
        </div>
        <Field className="flex items-center gap-3"><Switch checked={active} onCheckedChange={setActive} disabled={saving} />À venda</Field>
        <Button type="submit" loading={saving}>Salvar item</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
