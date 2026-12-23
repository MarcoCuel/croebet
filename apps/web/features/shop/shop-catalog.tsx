"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock } from "lucide-react";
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
import { catalogShopPrice, formatShopDiscountPercent } from "./promotion";

type Item = Shop["items"][number];
const purchaseButtonClass = "bg-tertiary";
const shopFilters = [
  { value: "all", label: "Todos" },
  { value: "available", label: "À venda" },
  { value: "promotion", label: "Em promoção" },
  { value: "owned", label: "Adquiridos" },
  { value: "equipped", label: "Equipado" },
] as const;
type ShopFilter = (typeof shopFilters)[number]["value"];

function matchesFilter(item: Item, filter: ShopFilter, equippedHatId: string | null, now: number) {
  switch (filter) {
    case "all": return true;
    case "available": return item.active && !item.owned;
    case "promotion": return item.active && !item.owned && catalogShopPrice(item, now) < item.originalPrice;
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

function remainingTime(end: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(end) - now) / 1000));
  const days = Math.floor(seconds / 86400);
  const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
  return days ? `${days}d ${time}` : time;
}

function Catalog({ signedIn }: { signedIn: boolean }) {
  const { avatar, displayName, username, openLogin, refreshWallet, refreshAccount } = useSession();
  const profile = { name: displayName ?? username ?? "Visitante", avatarUrl: avatar };
  const [data, setData] = useState<Shop>();
  const [clock, setClock] = useState({ now: 0, offset: 0 });
  const applyCatalog = useCallback((result: Shop) => {
    const now = Date.parse(result.serverTime);
    setClock({ now, offset: now - Date.now() });
    setData(result);
  }, []);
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
        if (active) applyCatalog(result);
      }, () => {
        if (active) setLoadError(true);
      });
    });
    return () => { active = false; };
  }, [attempt, applyCatalog]);

  const hasTimedPromotion = data?.items.some(item => item.promotion?.enabled &&
    [item.promotion.startsAt, item.promotion.endsAt].some(date => date && Date.parse(date) > clock.now));
  useEffect(() => {
    if (!hasTimedPromotion) return;
    const tick = () => setClock(previous => ({ ...previous, now: Date.now() + previous.offset }));
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", tick); };
  }, [hasTimedPromotion]);

  async function purchase(item: Item) {
    setPending(item.id);
    try {
      applyCatalog(await managementRequest(`/shop/items/${item.id}/purchase`, shopSchema, "POST", { price: item.price }));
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
      applyCatalog(await managementRequest("/shop/equipped-hat", shopSchema, "PUT", { itemId }));
      void refreshAccount().catch(() => {});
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
  const matchingStatus = data.items.filter(item => matchesFilter(item, filter, data.equippedHatId, clock.now));
  const visible = matchingStatus.filter(item => normalizeSearch(item.name).includes(query));

  const confirmationItem = confirmation && data.items.find(item => item.id === confirmation.id);
  const currentPrice = confirmationItem && catalogShopPrice(confirmationItem, clock.now);
  const priceChanged = confirmation && currentPrice !== confirmation.price;

  return (
    <section aria-label="Catálogo da loja" className="grid min-w-0 gap-4">
      <ListFilterBar
        filterLabel="Filtrar itens da loja"
        filters={shopFilters.filter(({ value }) => signedIn || value === "all" || value === "promotion").map(({ value, label }) => <Button key={value} type="button" size="sm"
          variant={filter === value ? "secondary" : "ghost"} aria-pressed={filter === value} onClick={() => setFilter(value)}>
          {label} {filter === value && <ListFilterCount count={matchingStatus.length} />}
        </Button>)}
        search={<SearchInput aria-label="Buscar itens da loja" placeholder="Buscar por nome" value={search}
          onChange={event => setSearch(event.target.value)} />}
      />
      {visible.length ? <ul className="grid content-start grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4">
        {visible.map(item => {
          const equipped = data.equippedHatId === item.id;
          const price = catalogShopPrice(item, clock.now);
          const discounted = !item.owned && item.active && price < item.originalPrice;
          return <Card asChild key={item.id} className="grid grid-rows-[auto_1fr_auto]">
            <li>
              <div className="relative">
                {discounted && item.promotion && <div className="absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-2">
                  <Badge className="bg-quaternary text-white">{formatShopDiscountPercent(item.originalPrice, price, item.promotion.type === "percent" ? item.promotion.amount : undefined)}</Badge>
                  {item.promotion.endsAt && <span role="timer" aria-label="Tempo restante da promoção" className="flex items-center gap-1 text-xs tabular-nums text-muted"><Clock className="size-3.5" aria-hidden="true" />{remainingTime(item.promotion.endsAt, clock.now)}</span>}
                </div>}
                <div role="img" aria-label={`Prévia de ${item.name} no avatar`} className="grid h-48 place-items-center">
                  <ProfileAvatar profile={{ ...profile, equippedHatUrl: item.imageUrl }} size="lg" />
                </div>
              </div>
              <div className="flex justify-between items-end">
                <div className="grid gap-2">
                  <h2 className="text-lg font-medium">{item.name}</h2>
                  {item.owned ? <Badge variant="secondary" size="sm">{equipped ? "Equipado" : "Adquirido"}</Badge>
                    : <div className="flex flex-wrap items-center gap-x-2">
                      <span className={discounted ? "text-tertiary" : undefined}><Balance value={price} /></span>
                      {discounted && <span className="text-sm text-muted line-through" aria-label={`Preço original: ${formatBalance.format(item.originalPrice)} Croins`}>{formatBalance.format(item.originalPrice)}</span>}
                    </div>}
                </div>
                <Button
                  variant={equipped ? "secondary" : "default"}
                  className={item.owned ? undefined : purchaseButtonClass}
                  disabled={!!pending}
                  loading={pending === item.id}
                  onClick={() => {
                    if (!signedIn) openLogin();
                    else if (item.owned) void equip(item);
                    else setConfirmation({ ...item, price });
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
          {priceChanged && <p role="status" className="mt-2 text-sm text-muted">O preço mudou. {currentPrice != null ? `Novo preço: ${formatBalance.format(currentPrice)} Croins.` : "Este item não está mais disponível."}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" disabled={!!pending} onClick={() => setConfirmation(null)}>Cancelar</Button>
            {priceChanged ? <Button className={purchaseButtonClass} disabled={!!pending || !confirmationItem || currentPrice == null} onClick={() => {
              if (confirmationItem && currentPrice != null) setConfirmation({ ...confirmationItem, price: currentPrice });
            }}>Revisar preço</Button> : <Button className={purchaseButtonClass} loading={!!pending} onClick={() => void purchase(confirmation)}>Confirmar compra</Button>}
          </div>
        </DialogContent>}
      </Dialog>
    </section>
  );
}
