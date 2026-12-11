import { startPublicApi } from "../public-api-fixture";
import { expect, test } from "@playwright/test";

let closeApi: (() => Promise<void>) | undefined;
test.beforeAll(async () => { closeApi = await startPublicApi(() => null); });
test.afterAll(async () => { await closeApi?.(); });

test("a roda do mouse sobre a sidebar mantém a rolagem suave da página quando o menu cabe", async ({ page, isMobile }) => {
  test.skip(isMobile, "A sidebar é exibida no desktop.");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/sobre");

  const menu = page.getByRole("complementary", { name: "Menu lateral" }).getByRole("navigation", { name: "Navegação principal" });
  await expect(menu.getByRole("link", { name: "Jogos" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\blenis\b/);
  await menu.getByRole("link", { name: "Jogos" }).hover();
  await page.mouse.wheel(0, 400);

  await expect(page.locator("html")).toHaveClass(/\blenis-smooth\b/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
});

test("a roda do mouse pode rolar os links quando o menu ultrapassa a altura disponível", async ({ page, isMobile }) => {
  test.skip(isMobile, "A sidebar é exibida no desktop.");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 260 });
  await page.goto("/sobre");

  const menu = page.getByRole("complementary", { name: "Menu lateral" }).getByRole("navigation", { name: "Navegação principal" });
  const scrollArea = menu.locator("..");
  await expect(page.locator("html")).toHaveClass(/\blenis\b/);
  await expect.poll(() => scrollArea.evaluate(area => area.scrollHeight - area.clientHeight)).toBeGreaterThan(0);
  await menu.getByRole("link").first().hover();
  await page.mouse.wheel(0, 60);

  await expect.poll(() => scrollArea.evaluate(area => area.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`troca de página durante a rolagem mantém o topo (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/sobre");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (reducedMotion === "no-preference") {
      await expect(page.locator("html")).toHaveClass(/lenis/);
    }

    await page.mouse.move(300, 400);
    await page.mouse.wheel(0, 650);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(20);
    // Activate an existing link without Playwright scrolling it into view first.
    await page.locator('a[href="/jogos"]').first().evaluate((link: HTMLAnchorElement) => link.click());
    await expect(page).toHaveURL("/jogos");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    // Check multiple frames so residual Lenis momentum cannot pass unnoticed.
    const positions = await page.evaluate(async () => {
      const values: number[] = [];
      const start = performance.now();
      while (performance.now() - start < 800) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        values.push(window.scrollY);
      }
      return values;
    });
    expect(positions.every((value) => value === 0)).toBe(true);
  });
}
