import assert from "node:assert/strict";
import { test } from "node:test";
import { activeShopOffers, catalogShopPrice, formatShopDiscountPercent, formatShopPromotionRemaining } from "../features/shop/promotion.ts";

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


test("destaques só incluem ofertas disponíveis e ordenam por maior desconto", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const promotion = { enabled: true, type: "fixed", amount: 20, startsAt: null, endsAt: null };
  const item = { id: "a", price: 80, originalPrice: 100, promotion, active: true, owned: false };
  const other = { ...item, id: "b", price: 50, promotion: { ...promotion, amount: 50 } };
  const owned = { ...other, id: "owned", owned: true };
  assert.equal(catalogShopPrice(owned, now), 50);
  const items = [
    item, owned, { ...other, id: "retired", active: false }, other,
    { ...other, id: "expired", promotion: { ...other.promotion, endsAt: new Date(now).toISOString() } },
    { ...other, id: "scheduled", promotion: { ...other.promotion, startsAt: new Date(now + 1000).toISOString() } },
  ];
  assert.deepEqual(activeShopOffers(items, now).map(offer => offer.id), ["b", "a"]);
});

test("o contador de promoção mostra as duas maiores unidades de tempo", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const remaining = seconds => formatShopPromotionRemaining(new Date(now + seconds * 1000).toISOString(), now);
  assert.equal(remaining(172741), "Termina em 1d 23h");
  assert.equal(remaining(86400), "Termina em 1d 0h");
  assert.equal(remaining(8100), "Termina em 2h 15min");
  assert.equal(remaining(332), "Termina em 5min 32s");
  assert.equal(remaining(30), "Termina em 30s");
  assert.equal(remaining(-1), "Termina em 0s");
});
