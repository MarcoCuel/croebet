import assert from "node:assert/strict";
import { test } from "node:test";
import { effectiveShopPrice, promotionalPrice, shopItemWriteSchema, shopPromotionStatus } from "../dist/index.js";

const promotion = { enabled: true, type: "percent", amount: 30, startsAt: "2026-12-23T12:00:00.000Z", endsAt: "2026-12-23T13:00:00.000Z" };
const item = { name: "Chapéu", category: "hat", price: 101, imageId: "93089d02-0b34-4b78-9d3e-f2679c190b5d", active: true, promotion };
test("descontos inteiros e intervalos com início inclusivo e término exclusivo", () => {
  const start = Date.parse(promotion.startsAt);
  const end = Date.parse(promotion.endsAt);
  assert.equal(effectiveShopPrice(101, promotion, start - 1), 101);
  assert.equal(effectiveShopPrice(101, promotion, start), 71);
  assert.equal(effectiveShopPrice(101, promotion, end - 1), 71);
  assert.equal(effectiveShopPrice(101, promotion, end), 101);
  assert.equal(shopPromotionStatus(promotion, end), "expired");
  assert.equal(effectiveShopPrice(101, { ...promotion, enabled: false }, start), 101);
  assert.equal(promotionalPrice(101, { type: "fixed", amount: 100 }), 1);
  assert.equal(promotionalPrice(Number.MAX_SAFE_INTEGER, { type: "percent", amount: 99 }), Number(BigInt(Number.MAX_SAFE_INTEGER) - BigInt(Number.MAX_SAFE_INTEGER) * 99n / 100n));
});
test("validação de promoções rejeita descontos inválidos, sem economia ou datas invertidas", () => {
  assert.equal(shopItemWriteSchema.safeParse(item).success, true);
  for (const candidate of [
    { ...promotion, amount: 100 }, { ...promotion, amount: 0 }, { ...promotion, type: "fixed", amount: 101 },
    { ...promotion, startsAt: promotion.endsAt }, { ...promotion, amount: 1 },
  ]) {
    assert.equal(shopItemWriteSchema.safeParse({ ...item, price: candidate.amount === 1 ? 2 : 101, promotion: candidate }).success, false);
  }
  assert.equal(shopItemWriteSchema.safeParse({ ...item, promotion: null }).success, true);
});
