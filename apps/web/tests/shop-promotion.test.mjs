import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogShopPrice, formatShopDiscountPercent } from "../features/shop/promotion.ts";

test("o catálogo não reaplica o desconto ao preço efetivo da API", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const endsAt = new Date(now + 1000).toISOString();
  const item = {
    price: 50,
    originalPrice: 250,
    promotion: { enabled: true, type: "fixed", amount: 200, startsAt: null, endsAt },
  };
  assert.equal(catalogShopPrice(item, now), 50);
  assert.equal(catalogShopPrice(item, now + 1000), 250);
  assert.equal(formatShopDiscountPercent(item.originalPrice, catalogShopPrice(item, now)), "-80%");
  assert.equal(catalogShopPrice({ ...item, price: 125, promotion: { ...item.promotion, type: "percent", amount: 50 } }, now), 125);
  assert.equal(catalogShopPrice({ ...item, promotion: null }, now), 250);
});

test("o badge sempre mostra porcentagem, inclusive para preço final não redondo", () => {
  assert.equal(formatShopDiscountPercent(300, 200), "-33,33%");
  assert.equal(formatShopDiscountPercent(101, 71, 30), "-30%");
});
