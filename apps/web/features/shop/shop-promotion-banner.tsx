"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Clock } from "lucide-react";
import type { Shop } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProfileAvatar, type ProfileIdentity } from "@/features/profile/profile-link";
import { Balance } from "@/features/wallet/balance";
import { formatBalance } from "@/features/wallet/wallet";
import { cn } from "@/lib/utils";
import { catalogShopPrice, formatShopDiscountPercent, formatShopPromotionRemaining } from "./promotion";

type Item = Shop["items"][number];

export function ShopPromotionBanner({ offers, profile, now, pending, onPurchase }: {
  offers: Item[];
  profile: ProfileIdentity;
  now: number;
  pending?: string;
  onPurchase: (item: Item) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const index = Math.max(0, offers.findIndex(item => item.id === selectedId));
  const item = offers[index];
  if (!item?.promotion) return null;
  const price = catalogShopPrice(item, now);
  const promotion = item.promotion;
  const discount = formatShopDiscountPercent(item.originalPrice, price, promotion.type === "percent" ? promotion.amount : undefined);
  const navigate = (offset: number) => setSelectedId(offers[(index + offset + offers.length) % offers.length].id);

  return (
    <Card asChild className="relative isolate grid min-w-0 gap-4 overflow-hidden bg-quaternary/12 p-10">
      <section aria-label="Ofertas em destaque" aria-roledescription={offers.length > 1 ? "carrossel" : undefined}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge className="bg-quaternary text-white">Oferta especial</Badge>
          {promotion.endsAt && <span role="timer" aria-label="Tempo restante da promoção" className="flex items-center gap-2 text-sm tabular-nums text-muted">
            <Clock className="size-4" aria-hidden="true" />{formatShopPromotionRemaining(promotion.endsAt, now)}
          </span>}
        </div>

        <div className="grid min-w-0 items-end gap-3 sm:min-h-50 sm:grid-cols-2 sm:gap-8" role="group" aria-roledescription={offers.length > 1 ? "slide" : undefined} aria-label={offers.length > 1 ? `${index + 1} de ${offers.length}: ${item.name}` : item.name}>
          <div className="grid min-w-0 content-center gap-3 sm:gap-4">
            <h2 className="break-words text-xl font-medium sm:text-4xl">{item.name}</h2>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-xl font-medium text-tertiary"><Balance value={price} /></span>
              <span className="text-sm text-muted line-through" aria-label={`Preço original: ${formatBalance.format(item.originalPrice)} Croins`}>{formatBalance.format(item.originalPrice)}</span>
              <Badge aria-label={`Desconto de ${discount.replace(/^-/,"")}`} className="bg-quaternary">{discount}</Badge>
            </div>
            <Button type="button" variant="tertiary" className="w-full sm:w-fit sm:min-w-36" disabled={!!pending} loading={pending === item.id}
              onClick={() => onPurchase(item)}>Comprar</Button>
          </div>

          <div className="pointer-events-none relative order-first grid h-36 min-w-0 place-items-center sm:order-none sm:h-60">
            <div aria-hidden="true" className="absolute size-36 rounded-full bg-quaternary/20 blur-3xl sm:size-56" />
            <div role="img" aria-label={`Prévia de ${item.name} no avatar`} className="relative">
              <ProfileAvatar profile={{ ...profile, equippedHatUrl: item.imageUrl }} size="xl" />
            </div>
          </div>
        </div>

        {offers.length > 1 && <nav aria-label="Navegar entre ofertas" className="flex items-center justify-center gap-3 sm:justify-end">
          <Button type="button" variant="secondary" size="icon" aria-label="Oferta anterior" onClick={() => navigate(-1)}><ChevronLeft className="size-5" aria-hidden="true" /></Button>
          {offers.length > 8 ? <span className="text-sm tabular-nums text-muted" aria-label={`Oferta ${index + 1} de ${offers.length}`}>{index + 1} / {offers.length}</span>
            : <div className="flex max-w-[60%] flex-wrap items-center justify-center gap-1" aria-label="Selecionar oferta">
              {offers.map((offer, i) => <Button key={offer.id} type="button" variant="ghost" size="icon-sm" aria-label={`Oferta ${i + 1}: ${offer.name}`} aria-current={index === i ? "true" : undefined}
                onClick={() => setSelectedId(offer.id)} className="rounded-full backdrop-blur-none">
                <span aria-hidden="true" className={cn("h-2 rounded-full transition-all motion-reduce:transition-none", index === i ? "w-5 bg-quaternary" : "w-2 bg-contrast/20")} />
              </Button>)}
            </div>}
          <Button type="button" variant="secondary" size="icon" aria-label="Próxima oferta" onClick={() => navigate(1)}><ChevronRight className="size-5" aria-hidden="true" /></Button>
        </nav>}
        <span className="sr-only" aria-live="polite" aria-atomic="true">{item.name}, {discount}, {formatBalance.format(price)} Croins</span>
      </section>
    </Card>
  );
}
