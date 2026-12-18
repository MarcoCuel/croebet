"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { shopSchema, type Shop } from "@croebet/shared";
import { EmptyState } from "@/components/shared/empty-state";
import { ListFilterBar, ListFilterCount } from "@/components/shared/list-filter-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/search-input";
import { ManagementRequestError, managementRequest } from "@/features/admin/management-api";
import { useSession } from "@/features/auth/session-context";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { Balance } from "@/features/wallet/balance";
import { formatBalance } from "@/features/wallet/wallet";
import { HostHat } from "./host-hat";

type Item = Shop["items"][number];
const purchaseButtonClass = "bg-tertiary";
const shopFilters = [
  { value: "all", label: "Todos" },
  { value: "available", label: "À venda" },
  { value: "owned", label: "Adquiridos" },
  { value: "equipped", label: "Equipado" },
] as const;
type ShopFilter = (typeof shopFilters)[number]["value"];

function matchesFilter(item: Item, filter: ShopFilter, equippedHatId: string | null) {
  switch (filter) {
    case "all": return true;
    case "available": return item.active && !item.owned;
    case "owned": return item.owned;
    case "equipped": return item.id === equippedHatId;
  }
}

const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function ShopCatalog() {
  const { userId, sessionReady } = useSession();
  if (!sessionReady) return <p role="status" className="text-sm text-muted">Carregando loja…</p>;
  return <Catalog key={userId ?? "guest"} signedIn={!!userId} />;
}

function Catalog({ signedIn }: { signedIn: boolean }) {
  const { avatar, displayName, username, openLogin, refreshWallet } = useSession();
  const profile = { name: displayName ?? username ?? "Visitante", avatarUrl: avatar };
  const [data, setData] = useState<Shop>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState<string>();
  const [confirmation, setConfirmation] = useState<Item | null>(null);
  const [filter, setFilter] = useState<ShopFilter>("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      void managementRequest("/shop", shopSchema).then(result => {
        if (active) setData(result);
      }, () => {
        if (active) setLoadError(true);
      });
    });
    return () => { active = false; };
  }, [attempt]);

  async function purchase(item: Item) {
    setPending(item.id);
    try {
      setData(await managementRequest(`/shop/items/${item.id}/purchase`, shopSchema, "POST", { price: item.price }));
      setConfirmation(null);
      void refreshWallet();
      toast.success("Item adquirido.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível comprar o item.");
      if (error instanceof ManagementRequestError && (error.code === "PRICE_CHANGED" || error.code === "ITEM_UNAVAILABLE")) {
        setConfirmation(null);
        setData(undefined);
        setAttempt(value => value + 1);
      }
    } finally {
      setPending(undefined);
    }
  }

  async function equip(item: Item) {
    const itemId = data?.equippedHatId === item.id ? null : item.id;
    setPending(item.id);
    try {
      setData(await managementRequest("/shop/equipped-hat", shopSchema, "PUT", { itemId }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o chapéu.");
    } finally {
      setPending(undefined);
    }
  }

  if (loadError) return <Card className="items-start gap-3">
    <p role="alert">Não foi possível carregar a loja.</p>
    <Button variant="secondary" onClick={() => { setLoadError(false); setAttempt(value => value + 1); }}>Tentar novamente</Button>
  </Card>;

  if (!data) return <p role="status" className="text-sm text-muted">Carregando loja…</p>;
  const query = normalizeSearch(search.trim());
  const matchingStatus = data.items.filter(item => matchesFilter(item, filter, data.equippedHatId));
  const visible = matchingStatus.filter(item => normalizeSearch(item.name).includes(query));

  return (
    <section aria-label="Catálogo da loja" className="grid min-w-0 gap-4">
      <ListFilterBar
        filterLabel="Filtrar itens da loja"
        filters={signedIn ? shopFilters.map(({ value, label }) => <Button key={value} type="button" size="sm"
          variant={filter === value ? "secondary" : "ghost"} aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {label} {filter === value && <ListFilterCount count={matchingStatus.length} />}
        </Button>) : undefined}
        search={<SearchInput aria-label="Buscar itens da loja" placeholder="Buscar por nome" value={search}
          onChange={event => setSearch(event.target.value)} />}
      />
      {visible.length ? <ul className="grid content-start grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4">
        {visible.map(item => {
          const equipped = data.equippedHatId === item.id;
          return <Card asChild key={item.id} className="grid grid-rows-[auto_1fr_auto]">
            <li>
              <div role="img" aria-label={`Prévia de ${item.name} no avatar`} className="grid h-48 place-items-center">
                <div className="relative size-14">
                  <ProfileAvatar profile={profile} className="size-14" />
                  <HostHat imageUrl={item.imageUrl} decorative />
                </div>
              </div>
              <div className="flex justify-between items-end">
                <div className="grid gap-2">
                  <h2 className="text-lg font-medium">{item.name}</h2>
                  {item.owned ? <Badge variant="secondary">{equipped ? "Equipado" : "Adquirido"}</Badge>
                    : <Balance value={item.price} showCurrency size="sm" />}
                </div>
                <Button
                  variant={equipped ? "secondary" : "default"}
                  className={item.owned ? undefined : purchaseButtonClass}
                  disabled={!!pending}
                  loading={pending === item.id}
                  onClick={() => {
                    if (!signedIn) openLogin();
                    else if (item.owned) void equip(item);
                    else setConfirmation(item);
                  }}
                >
                  {item.owned ? equipped ? "Desequipar" : "Equipar" : "Comprar"}
                </Button>
              </div>
            </li>
          </Card>;
        })}
      </ul> : <Card><EmptyState title={data.items.length ? "Nenhum item encontrado." : "A loja ainda não tem itens disponíveis."} /></Card>}
      <Dialog open={!!confirmation} onOpenChange={open => { if (!open && !pending) setConfirmation(null); }}>
        {confirmation && <DialogContent>
          <DialogTitle>Comprar {confirmation.name}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted">
            Sua carteira será debitada em {formatBalance.format(confirmation.price)} {confirmation.price === 1 ? "Croin" : "Croins"}.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" disabled={!!pending} onClick={() => setConfirmation(null)}>Cancelar</Button>
            <Button className={purchaseButtonClass} loading={!!pending} onClick={() => void purchase(confirmation)}>Confirmar compra</Button>
          </div>
        </DialogContent>}
      </Dialog>
    </section>
  );
}
