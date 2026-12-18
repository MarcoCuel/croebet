"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { adminShopItemSchema, commandResultSchema, shopCategoryLabels, shopItemWriteSchema, type AdminShopItem, type ShopItemLifecycle } from "@croebet/shared";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/features/auth/session-context";
import { ImagePicker } from "@/features/media/image-picker";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { HostHat } from "@/features/shop/host-hat";
import { Balance } from "@/features/wallet/balance";
import { AdminFilterCount, AdminListHeader } from "./admin-list-header";
import { managementRequest, ManagementRequestError } from "./management-api";

const lifecycleLabels = {
  delete: "Excluir item",
  archive: "Arquivar item",
  restore: "Restaurar item",
};
const lifecycleDescriptions = {
  delete: "O item será removido da loja. A imagem continuará na biblioteca de mídia.",
  archive: "O item sairá de venda. Quem já comprou poderá continuar usando o item.",
  restore: "O item voltará ao catálogo administrativo. Para disponibilizá-lo na loja, ative a opção À venda.",
};

const shopFilters = [
  { value: "all", label: "Todos" },
  { value: "active", label: "À venda" },
  { value: "inactive", label: "Fora da loja" },
  { value: "archived", label: "Arquivados" },
] as const;
type ShopFilter = typeof shopFilters[number]["value"];

function matchesShopFilter(item: AdminShopItem, filter: ShopFilter) {
  if (filter === "archived") return item.archived;
  return !item.archived && (filter === "all" || item.active === (filter === "active"));
}

const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function AdminShop({ items }: { items: AdminShopItem[] }) {
  const [filter, setFilter] = useState<ShopFilter>("all");
  const [search, setSearch] = useState("");
  const query = normalizeSearch(search.trim());
  const matchingStatus = items.filter(item => matchesShopFilter(item, filter));
  const visible = matchingStatus.filter(item => normalizeSearch(item.name).includes(query));
  return (
    <div className="grid min-w-0 gap-4">
      <AdminListHeader
        create={{ href: "/admin/loja/novo", label: "Criar item" }}
        filterLabel="Status dos itens"
        filters={shopFilters.map(({ value, label }) => <Button key={value} size="sm"
          variant={filter === value ? "secondary" : "ghost"} aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {label} {filter === value && <AdminFilterCount count={matchingStatus.length} />}
        </Button>)}
        search={<SearchInput aria-label="Buscar itens da loja" placeholder="Buscar por nome" value={search}
          onChange={event => setSearch(event.target.value)} />}
      />
      <Card className="overflow-hidden p-0 sm:p-0">
        {visible.length ? <ul aria-label="Itens da loja" className="divide-y divide-contrast/6">
          {visible.map(item => <li key={item.id}>
            <Link href={`/admin/loja/${item.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-contrast/4">
              <div className="bg-contrast/3 size-14 rounded-xl flex justify-center items-center">
                <Image src={item.imageUrl} width={40} height={40} unoptimized alt="" className="size-10 shrink-0 object-contain" />
              </div>
              <div className="grid min-w-0 flex-1 grid-cols-3 items-center gap-4">
                <div className="min-w-0">
                  <p className="break-words font-medium">{item.name}</p>
                  <p className="text-sm text-muted">{shopCategoryLabels[item.category]}</p>
                </div>

                <Balance value={item.price} />

                <Badge variant={item.active && !item.archived ? "default" : "secondary"}>
                  {item.archived ? "Arquivado" : item.active ? "À venda" : "Fora da loja"}
                </Badge>
              </div>
              <ChevronRight className="size-6 text-muted" aria-hidden="true" />
            </Link>
          </li>)}
        </ul> : <EmptyState title={items.length === 0 ? "Nenhum item cadastrado." : "Nenhum item encontrado."} />}
      </Card>
    </div>
  );
}

export function ShopItemEditor({ initial, purchaseCount = 0, children }: { initial?: AdminShopItem; purchaseCount?: number; children?: ReactNode }) {
  const router = useRouter();
  const { avatar, displayName, username } = useSession();
  const [item, setItem] = useState(initial);
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "");
  const [active, setActive] = useState(initial?.active ?? false);
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState(false);
  const action: ShopItemLifecycle["action"] = item?.archived ? "restore" : purchaseCount > 0 ? "archive" : "delete";
  return <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:grid-rows-[auto_1fr]">
    <form id="shop-item-editor" className="min-w-0" onSubmit={async event => {
      event.preventDefault();
      if (saving) return;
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
        toast.success("Item salvo.");
        if (item) {
          setItem(saved);
          router.refresh();
        } else {
          router.replace(`/admin/loja/${saved.id}`);
          return;
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível salvar o item.");
      }
      setSaving(false);
    }}>
      <Card className="grid min-w-0 gap-4" inert={saving}>
        <h1 className="sr-only">{item?.name ?? "Novo item"}</h1>
        <Field>Nome<Input name="name" defaultValue={item?.name} maxLength={100} required disabled={saving} /></Field>
        <Field>Categoria<Select name="category" defaultValue={item?.category ?? "hat"} disabled={saving}>
          {Object.entries(shopCategoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select></Field>
        <Field>Preço em Croins<Input name="price" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1} defaultValue={item?.price} required disabled={saving} /></Field>
      </Card>
    </form>
    <aside className="grid min-w-0 gap-4 xl:sticky xl:top-(--header-height) xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-label="Configurações do item">
      <Button type="submit" form="shop-item-editor" loading={saving} disabled={saving}>{item ? "Salvar item" : "Criar item"}</Button>
      <Card className="grid min-w-0 gap-4" inert={saving}>
        {item?.archived ? <Badge variant="secondary" className="justify-self-start">Arquivado</Badge>
          : <Field className="flex items-center justify-between gap-3">À venda<Switch checked={active} onCheckedChange={setActive} disabled={saving} /></Field>}
        <div className="grid gap-2">
          <p className="text-sm font-semibold">Imagem</p>
          <div className="grid gap-4">
            <ImagePicker value={imageUrl} onChange={setImageUrl} disabled={saving} />
            {imageUrl && <div className="grid justify-items-center gap-2">
              <div className="relative size-14">
                <ProfileAvatar profile={{ name: displayName ?? "Host", avatarUrl: avatar, username }} className="size-14" />
                <HostHat imageUrl={imageUrl} decorative />
              </div>
              <span className="text-xs text-muted">Prévia no lobby</span>
            </div>}
          </div>
        </div>
      </Card>
      {item && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setConfirmation(true)}>{lifecycleLabels[action]}</Button>}
    </aside>
    {item && <Dialog open={confirmation} onOpenChange={open => { if (!saving) setConfirmation(open); }}>
      <DialogContent>
        <DialogTitle>{lifecycleLabels[action]}?</DialogTitle>
        <DialogDescription>{lifecycleDescriptions[action]}</DialogDescription>
        <div className="flex justify-end gap-3">
          <Button variant="outline" disabled={saving} onClick={() => setConfirmation(false)}>Cancelar</Button>
          <Button loading={saving} disabled={saving} onClick={async () => {
            setSaving(true);
            try {
              await managementRequest(`/admin/shop/${item.id}/lifecycle`, commandResultSchema, "POST", { action, version: item.version });
              toast.success(action === "delete" ? "Item excluído." : action === "archive" ? "Item arquivado." : "Item restaurado.");
              setConfirmation(false);
              if (action === "delete") router.replace("/admin/loja");
              router.refresh();
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Não foi possível concluir a operação.");
              if (error instanceof ManagementRequestError && ["SHOP_ITEM_PURCHASED", "VERSION_CONFLICT"].includes(error.code ?? "")) {
                setConfirmation(false);
                router.refresh();
              }
            } finally {
              setSaving(false);
            }
          }}>{lifecycleLabels[action]}</Button>
        </div>
      </DialogContent>
    </Dialog>}
    {children && <div className="grid min-w-0 gap-4">{children}</div>}
  </div>;
}
