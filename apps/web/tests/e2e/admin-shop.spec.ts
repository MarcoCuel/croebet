import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";

const admin = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Marco", displayName: "Marco", role: "admin" };
const imageId = "93089d02-0b34-4b78-9d3e-f2679c190b5c";
const item = {
  promotion: null as null | { enabled: boolean; type: string; amount: number; startsAt: string | null; endsAt: string | null },
  id: "93089d02-0b34-4b78-9d3e-f2679c190b5d", name: "Coroa rosa", category: "hat", price: 12,
  imageId, imageUrl: `/api/v1/media/${imageId}.webp`, active: true, version: 1, archived: false,
};
const inactiveItem = { ...item, id: "93089d02-0b34-4b78-9d3e-f2679c190b60", name: "Chapéu azul", active: false };
const purchase = {
  operationId: "93089d02-0b34-4b78-9d3e-f2679c190b5e", userId: "93089d02-0b34-4b78-9d3e-f2679c190b5f",
  displayName: "Antônio Silva", username: "Tonho", avatarUrl: null, itemName: "Coroa antiga",
  createdAt: "2026-12-18T05:30:00.000Z", price: 8,
};
let saved = { ...item };
let closeApi: () => Promise<void>;
test.beforeAll(async () => {
  closeApi = await startPublicApi(request => request.headers.cookie?.includes("admin-shop-test") ? admin : null, async (request, response) => {
    const url = new URL(request.url ?? "/", "http://fixture");
    const path = "/api/v1/admin/shop";
    if (url.pathname !== path && url.pathname !== `${path}/${item.id}`) return false;
    const q = url.searchParams.get("q");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify(url.pathname === path ? { items: [saved, inactiveItem] } : {
      item: saved, purchases: { items: q && q !== "Tonho" ? [] : [purchase], hasMore: false, total: 1 },
      audit: { items: [], hasMore: false },
    }));
    return true;
  });
});
test.afterAll(async () => { await closeApi?.(); });

test("abre a interna, edita o item e consulta a compra pelo valor original", async ({ context, page, baseURL }) => {
  saved = { ...item };
  await context.addCookies([{ name: "croebet-session", value: "admin-shop-test", url: baseURL! }]);
  await page.route(`**${item.imageUrl}`, route => route.fulfill({ path: "public/croin.png" }));
  await page.route("**/api/v1/auth/csrf", route => route.fulfill({ json: { token: "fixture" } }));
  await page.route(`**/api/v1/admin/shop/${item.id}`, async route => {
    if (route.request().method() !== "PATCH") return route.continue();
    expect(route.request().postDataJSON()).toEqual({
      name: "Coroa nova", category: "hat", price: 12, imageId, active: true, version: 1,
      promotion: { enabled: true, type: "fixed", amount: 4, startsAt: null, endsAt: null },
    });
    saved = { ...item, name: "Coroa nova", version: 2, promotion: route.request().postDataJSON().promotion };
    await route.fulfill({ json: saved });
  });

  await page.goto("/admin/loja");
  const filters = page.getByRole("navigation", { name: "Status dos itens" });
  const itemSearch = page.getByRole("searchbox", { name: "Buscar itens da loja" });
  const activeLink = page.getByRole("link", { name: /Coroa rosa/ });
  const inactiveLink = page.getByRole("link", { name: /Chapéu azul/ });
  await expect(activeLink).toBeVisible();
  await expect(inactiveLink).toBeVisible();
  await filters.getByRole("button", { name: "Fora da loja" }).click();
  await itemSearch.fill("chapeu");
  await expect(inactiveLink).toBeVisible();
  await expect(activeLink).toHaveCount(0);
  await filters.getByRole("button", { name: "À venda" }).click();
  await expect(page.getByText("Nenhum item encontrado.")).toBeVisible();
  await itemSearch.fill("coroa");
  await activeLink.click();
  await expect(page).toHaveURL(`/admin/loja/${item.id}`);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("header.topbar").getByText("Coroa rosa", { exact: true })).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Coroa antiga" });
  await expect(row.getByRole("link", { name: /Antônio Silva/ })).toHaveAttribute("href", `/admin/usuarios/${purchase.userId}`);
  await expect(row.getByRole("cell", { name: "8", exact: true })).toBeVisible();
  await expect(row.locator("time")).toHaveAttribute("datetime", purchase.createdAt);
  await expect(row.locator("time")).toHaveText(/02:30/);

  await page.getByLabel("Nome", { exact: true }).fill("Coroa nova");
  await page.getByRole("switch", { name: "Desconto", exact: true }).click();
  await page.getByLabel("Porcentagem de desconto").fill("50");
  await expect(page.getByText("Saldo de 6 Croins", { exact: true })).toBeAttached();
  await page.getByLabel("Tipo de desconto").selectOption("fixed");
  await page.getByLabel("Preço final em Croins").fill("8");
  await page.getByRole("complementary", { name: "Configurações do item" }).getByRole("button", { name: "Salvar item" }).click();
  await expect(page.locator("header.topbar").getByText("Coroa nova", { exact: true })).toBeVisible();
  await expect(row).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Buscar comprador" });
  await search.fill("Outro");
  await search.press("Enter");
  await expect(page.getByText("Nenhuma compra encontrada para essa busca.")).toBeVisible();
  await search.fill("Tonho");
  await search.press("Enter");
  await expect(row).toBeVisible();

  await page.reload();
  await expect(page.locator("header.topbar").getByText("Coroa nova", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Preço final em Croins")).toHaveValue("8");
  const settings = page.getByRole("complementary", { name: "Configurações do item" });
  const preview = settings.getByRole("img", { name: "Prévia do chapéu no avatar" });
  await expect(preview.locator('[data-slot="avatar-hat"]')).toBeVisible();
  const image = settings.getByRole("img", { name: "Imagem", exact: true });
  await expect(image).toBeVisible();
  await settings.getByRole("button", { name: "Remover imagem" }).click();
  await expect(settings.getByRole("button", { name: "Selecionar imagem" })).toBeVisible();

  await page.route(`**/api/v1/admin/shop/${item.id}/lifecycle`, async route => {
    expect(route.request().postDataJSON()).toEqual({ action: "archive", version: 2 });
    saved = { ...saved, active: false, archived: true, version: 3 };
    await route.fulfill({ json: { ok: true } });
  });
  await settings.getByRole("button", { name: "Arquivar item" }).click();
  await page.getByRole("dialog", { name: "Arquivar item?" }).getByRole("button", { name: "Arquivar item" }).click();
  await expect(settings.getByRole("button", { name: "Restaurar item" })).toBeVisible();
  await expect(row).toBeVisible();

  await page.getByRole("link", { name: "Voltar à loja" }).click();
  const archivedLink = page.getByRole("link", { name: /Coroa nova/ });
  await expect(archivedLink).toHaveCount(0);
  await filters.getByRole("button", { name: "Arquivados" }).click();
  await expect(archivedLink).toBeVisible();
  await page.getByRole("link", { name: "Criar item" }).click();
  await expect(page).toHaveURL("/admin/loja/novo");
  await expect(page.locator("header.topbar").getByText("Novo item", { exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Configurações do item" }).getByRole("button", { name: "Criar item" })).toBeVisible();
});
