import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";

const user = {
  id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Tonho", displayName: "Tonho", role: "user",
  avatarUrl: "/api/v1/avatars/93089d02-0b34-4b78-9d3e-f2679c190b5b.webp",
};
const item = {
  id: "93089d02-0b34-4b78-9d3e-f2679c190b5d", name: "Coroa rosa", category: "hat", price: 8, originalPrice: 8, imageUrl: "/host.svg", active: true,
};
const otherHat = { ...item, id: "93089d02-0b34-4b78-9d3e-f2679c190b5e", name: "Chapéu verde", owned: false };
let closeApi: () => Promise<void>;
test.beforeAll(async () => {
  closeApi = await startPublicApi(request => request.headers.cookie?.includes("shop-test") ? user : null);
});
test.afterAll(async () => { await closeApi?.(); });

test("compra, equipa e desequipa o chapéu pela própria loja", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "croebet-session", value: "shop-test", url: baseURL! }]);
  let owned = false;
  let equippedHatId: string | null = null;
  await page.route("**/api/v1/me", route => route.fulfill({ json: { user: { ...user, equippedHatUrl: equippedHatId ? item.imageUrl : undefined } } }));
  const catalog = () => ({ items: [{ ...item, owned }, otherHat], equippedHatId, serverTime: new Date().toISOString() });
  await page.route(`**${user.avatarUrl}`, route => route.fulfill({ path: "public/croin.png" }));
  await page.route("**/api/v1/shop", route => route.fulfill({ json: catalog() }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "fixture" } }));
  await page.route(`**/api/v1/shop/items/${item.id}/purchase`, route => {
    expect(route.request().postDataJSON()).toEqual({ price: 8 });
    owned = true;
    return route.fulfill({ json: catalog() });
  });
  await page.route("**/api/v1/shop/equipped-hat", route => {
    expect(route.request().method()).toBe("PUT");
    const current = equippedHatId;
    equippedHatId = route.request().postDataJSON().itemId;
    expect(equippedHatId).toBe(current ? null : item.id);
    return route.fulfill({ json: catalog() });
  });

  await page.goto("/loja");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: item.name, exact: true }) });
  const filters = page.getByRole("navigation", { name: "Filtrar itens da loja" });
  const search = page.getByRole("searchbox", { name: "Buscar itens da loja" });
  const otherCard = page.getByRole("heading", { name: otherHat.name, exact: true });
  await filters.getByRole("button", { name: "À venda" }).click();
  await search.fill("chapeu");
  await expect(otherCard).toBeVisible();
  await expect(card).toHaveCount(0);
  await filters.getByRole("button", { name: "Adquiridos" }).click();
  await expect(page.getByText("Nenhum item encontrado.")).toBeVisible();
  await search.clear();
  await filters.getByRole("button", { name: "Todos" }).click();
  const preview = card.getByRole("img", { name: `Prévia de ${item.name} no avatar` });
  await expect(preview.locator('[data-slot="avatar-image"]')).toBeVisible();
  await expect(preview.locator('[data-slot="avatar-image"]')).toHaveJSProperty("complete", true);
  const avatar = preview.locator('[data-slot="avatar"]');
  const shadow = await avatar.evaluate(element => {
    const style = getComputedStyle(element, "::before");
    return { shadow: style.boxShadow, pointerEvents: style.pointerEvents, radius: style.borderRadius };
  });
  expect(shadow.shadow).toContain("inset");
  expect(shadow.pointerEvents).toBe("none");
  expect(shadow.radius).toBe(await avatar.evaluate(element => getComputedStyle(element).borderRadius));
  const hat = preview.locator(`img[src="${item.imageUrl}"]`);
  await expect(hat).toBeVisible();
  expect((await hat.boundingBox())?.width).toBeCloseTo(56 * 0.72, 1);
  await expect(avatar).toHaveCSS("width", "56px");

  const otherPreview = page.getByRole("img", { name: `Prévia de ${otherHat.name} no avatar` });
  const previewHeight = (await otherPreview.boundingBox())!.height;
  const cardHeight = (await card.boundingBox())!.height;

  await card.getByRole("button", { name: "Comprar" }).click();
  const confirmation = page.getByRole("dialog", { name: "Comprar Coroa rosa" });
  await expect(confirmation.getByText("8 Croins", { exact: false })).toBeVisible();
  await confirmation.getByRole("button", { name: "Confirmar compra" }).click();

  await expect(card.getByText("Adquirido")).toBeVisible();
  await expect(card.getByText("Saldo de 8 Croins", { exact: true })).toBeAttached();
  await filters.getByRole("button", { name: "À venda" }).click();
  await expect(card).toHaveCount(0);
  await expect(otherCard).toBeVisible();
  await filters.getByRole("button", { name: "Adquiridos" }).click();
  await expect(otherCard).toHaveCount(0);
  expect(await preview.boundingBox()).toMatchObject({ height: previewHeight });
  expect(await card.boundingBox()).toMatchObject({ height: cardHeight });
  await card.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(card.getByText("Equipado", { exact: true })).toBeVisible();
  await expect(card.getByText("Equipado", { exact: true })).toHaveCSS("position", "absolute");
  await expect(card.getByText("Saldo de 8 Croins", { exact: true })).toBeAttached();
  await expect(page.locator('header [data-slot="avatar-hat"]').first()).toBeVisible();
  await filters.getByRole("button", { name: "Equipado" }).click();
  await expect(card).toBeVisible();
  expect(await preview.boundingBox()).toMatchObject({ height: previewHeight });
  expect(await card.boundingBox()).toMatchObject({ height: cardHeight });
  await page.reload();
  await filters.getByRole("button", { name: "Equipado" }).click();
  await card.getByRole("button", { name: "Desequipar" }).click();
  await expect(page.getByText("Nenhum item encontrado.")).toBeVisible();
  await filters.getByRole("button", { name: "Adquiridos" }).click();
  await expect(card.getByRole("button", { name: "Equipar", exact: true })).toBeVisible();
  await expect(page.locator('header [data-slot="avatar-hat"]')).toHaveCount(0);
});

test("promoção temporária expira com a compra aberta e exige revisar o preço", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "croebet-session", value: "shop-test", url: baseURL! }]);
  const now = new Date("2026-12-23T12:00:00Z");
  await page.clock.install({ time: now });
  const promotion = { enabled: true, type: "percent", amount: 50, startsAt: null, endsAt: new Date(now.getTime() + 120000).toISOString() };
  let purchased = false;
  const catalog = () => ({ items: [{ ...item, price: purchased ? 8 : 4, owned: purchased, promotion: purchased ? null : promotion }, otherHat], equippedHatId: null, serverTime: now.toISOString() });
  await page.route("**/api/v1/shop", route => route.fulfill({ json: catalog() }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "fixture" } }));
  await page.route(`**/api/v1/shop/items/${item.id}/purchase`, route => {
    expect(route.request().postDataJSON()).toEqual({ price: 8 });
    purchased = true;
    return route.fulfill({ json: catalog() });
  });
  await page.goto("/loja");
  const filters = page.getByRole("navigation", { name: "Filtrar itens da loja" });
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: item.name, exact: true }) });
  await filters.getByRole("button", { name: "Em promoção" }).click();
  await expect(card.getByText("-50%")).toBeVisible();
  await expect(card.getByRole("timer")).toHaveText(/^Termina em \d+min \d+s$/);
  await expect(page.getByRole("heading", { name: otherHat.name })).toHaveCount(0);
  await card.getByRole("button", { name: "Comprar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/debitada em 4 Croins/)).toBeVisible();
  await page.clock.fastForward(121000);
  await expect(dialog.getByText(/Novo preço: 8 Croins/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Confirmar compra" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Revisar preço" }).click();
  await expect(dialog.getByText(/debitada em 8 Croins/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(dialog).toHaveCount(0);
  await filters.getByRole("button", { name: "Todos" }).click();
  await expect(card.getByText("Adquirido")).toBeVisible();
  await expect(card.getByText("Saldo de 8 Croins", { exact: true })).toBeAttached();
  await expect(page.getByRole("region", { name: "Ofertas em destaque" })).toHaveCount(0);
});

test("preço final fixo usa o preço original e mostra a porcentagem de desconto", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "croebet-session", value: "shop-test", url: baseURL! }]);
  const promotion = { enabled: true, type: "fixed", amount: 200, startsAt: null, endsAt: null };
  let owned = false;
  const catalog = () => ({ items: [{ ...item, name: "Gorro", originalPrice: 250, price: 50, owned, promotion }], equippedHatId: null, serverTime: new Date().toISOString() });
  await page.route(`**${user.avatarUrl}`, route => route.fulfill({ path: "public/croin.png" }));
  await page.route("**/api/v1/shop", route => route.fulfill({ json: catalog() }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "fixture" } }));
  await page.route(`**/api/v1/shop/items/${item.id}/purchase`, route => {
    expect(route.request().postDataJSON()).toEqual({ price: 50 });
    owned = true;
    return route.fulfill({ json: catalog() });
  });
  await page.goto("/loja");
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Gorro", exact: true }) });
  await expect(card.getByText("-80%", { exact: true })).toBeVisible();
  await expect(card.getByText("Saldo de 50 Croins", { exact: true })).toBeAttached();
  await expect(card.getByLabel("Preço original: 250 Croins")).toHaveText("250");
  await expect(page.locator('[data-slot="banner"]').getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ofertas em destaque" })).toHaveCount(0);
  await card.getByRole("button", { name: "Comprar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/debitada em 50 Croins/)).toBeVisible();
  await dialog.getByRole("button", { name: "Confirmar compra" }).click();
  await expect(card.getByText("Adquirido")).toBeVisible();
  await expect(card.getByText("Adquirido")).toHaveCSS("position", "absolute");
  await expect(card.getByText("-80%", { exact: true })).toBeVisible();
  await expect(card.getByText("Saldo de 50 Croins", { exact: true })).toBeAttached();
  await expect(card.getByLabel("Preço original: 250 Croins")).toHaveText("250");
  await expect(page.locator('[data-slot="banner"]').getByRole("heading", { level: 1 })).toBeVisible();
});


test("o banner institucional permanece visível quando a promoção expira", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "croebet-session", value: "shop-test", url: baseURL! }]);
  const now = new Date("2026-12-23T12:00:00Z");
  await page.clock.install({ time: now });
  const promotion = { enabled: true, type: "percent", amount: 75, startsAt: null, endsAt: new Date(now.getTime() + 120000).toISOString() };
  const items = [{ ...item, owned: false, price: 2, promotion }];
  await page.route("**/api/v1/shop", route => route.fulfill({ json: { items, equippedHatId: null, serverTime: now.toISOString() } }));
  await page.goto("/loja");
  const title = page.locator('[data-slot="banner"]').getByRole("heading", { level: 1 });
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: item.name, exact: true }) });
  await expect(title).toBeVisible();
  await expect(card.getByText("-75%", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ofertas em destaque" })).toHaveCount(0);
  await page.clock.fastForward(121000);
  await expect(card.getByText("-75%", { exact: true })).toHaveCount(0);
  await expect(card.getByText("Saldo de 8 Croins", { exact: true })).toBeAttached();
  await expect(title).toBeVisible();
});
