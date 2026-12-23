import { effectiveShopPrice, type Shop } from "@croebet/shared";

type CatalogItem = Shop["items"][number];

/** The API's price already includes any active discount. Project it from the original price only. */
export function catalogShopPrice(item: CatalogItem, now: number) {
  return effectiveShopPrice(item.originalPrice, item.promotion, now);
}

const percentageFormat = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** Keep the configured percentage or derive it from the final price for fixed promotions. */
export function formatShopDiscountPercent(originalPrice: number, finalPrice: number, configuredPercent?: number) {
  if (configuredPercent !== undefined) return `-${percentageFormat.format(configuredPercent / 100)}`;
  const fraction = (originalPrice - finalPrice) / originalPrice;
  if (fraction > 0 && fraction < 0.0001) return "<0,01%";
  if (fraction > 0.9999 && fraction < 1) return ">99,99%";
  return `-${percentageFormat.format(fraction)}`;
}

export function isShopOffer(item: CatalogItem, now: number) {
  return item.active && !item.owned && catalogShopPrice(item, now) < item.originalPrice;
}

export function activeShopOffers(items: CatalogItem[], now: number) {
  return items.filter(item => isShopOffer(item, now)).sort((a, b) =>
    catalogShopPrice(a, now) / a.originalPrice - catalogShopPrice(b, now) / b.originalPrice);
}

export function formatShopPromotionRemaining(end: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(end) - now) / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds / 3600) % 24;
  const minutes = Math.floor(seconds / 60) % 60;
  if (days) return `Termina em ${days}d ${hours}h`;
  if (hours) return `Termina em ${hours}h ${minutes}min`;
  if (minutes) return `Termina em ${minutes}min ${seconds % 60}s`;
  return `Termina em ${seconds}s`;
}
