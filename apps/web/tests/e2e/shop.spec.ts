import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";

const user = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Tonho", displayName: "Tonho", role: "user" };
const item = {
  id: "93089d02-0b34-4b78-9d3e-f2679c190b5d", name: "Coroa rosa", category: "hat", price: 8, imageUrl: "/host.svg", active: true,
};
let closeApi: () => Promise<void>;
test.beforeAll(async () => {
  closeApi = await startPublicApi(request => request.headers.cookie?.includes("shop-test") ? user : null);
});
test.afterAll(async () => { await closeApi?.(); });

test("compra, equipa e desequipa o chapéu pela própria loja", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "croebet-session", value: "shop-test", url: baseURL! }]);
  let owned = false;
  let equippedHatId: string | null = null;
  const catalog = () => ({ items: [{ ...item, owned }], equippedHatId });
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
  await card.getByRole("button", { name: "Comprar" }).click();
  const confirmation = page.getByRole("dialog", { name: "Comprar Coroa rosa" });
  await expect(confirmation.getByText("8 Croins", { exact: false })).toBeVisible();
  await confirmation.getByRole("button", { name: "Confirmar compra" }).click();

  await expect(card.getByText("Adquirido")).toBeVisible();
  await card.getByRole("button", { name: "Equipar", exact: true }).click();
  await expect(card.getByText("Equipado", { exact: true })).toBeVisible();
  await page.reload();
  await card.getByRole("button", { name: "Desequipar" }).click();
  await expect(card.getByRole("button", { name: "Equipar", exact: true })).toBeVisible();
});
