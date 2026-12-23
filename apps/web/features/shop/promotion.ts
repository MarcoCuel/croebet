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
