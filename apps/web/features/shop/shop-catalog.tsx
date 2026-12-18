"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { shopCategoryLabels, shopSchema, type Shop } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ManagementRequestError, managementRequest } from "@/features/admin/management-api";
import { useSession } from "@/features/auth/session-context";
import { ProfileAvatar } from "@/features/profile/profile-link";
import { Balance } from "@/features/wallet/balance";
import { formatBalance } from "@/features/wallet/wallet";
import { HostHat } from "./host-hat";

type Item = Shop["items"][number];
const purchaseButtonClass = "bg-tertiary";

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
  if (!data.items.length) return <Card className="text-sm text-muted">A loja ainda não tem itens disponíveis.</Card>;

  return (
    <section aria-labelledby="shop-hats">
      <h1 id="shop-hats" className="mb-4 text-lg font-semibold">{shopCategoryLabels.hat}</h1>
      <ul className="grid content-start grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4">
        {data.items.map(item => {
          const equipped = data.equippedHatId === item.id;
          return <Card asChild key={item.id} className="grid grid-rows-[auto_1fr_auto] gap-4">
            <li>
              <div role="img" aria-label={`Prévia de ${item.name} no avatar`} className="grid h-36 place-items-center rounded-lg bg-contrast/3">
                <div className="relative size-14">
                  <ProfileAvatar profile={profile} className="size-14" />
                  <HostHat imageUrl={item.imageUrl} decorative />
                </div>
              </div>
              <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 self-start">
                <h2 className="min-w-0 wrap-break-word font-medium">{item.name}</h2>
                {item.owned ? <Badge variant="secondary">{equipped ? "Equipado" : "Adquirido"}</Badge>
                  : <Balance value={item.price} showCurrency />}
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
            </li>
          </Card>;
        })}
      </ul>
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
