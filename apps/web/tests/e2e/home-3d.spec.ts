import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";

let closeApi: (() => Promise<void>) | undefined;
test.beforeAll(async () => { closeApi = await startPublicApi(() => null); });
test.afterAll(async () => { await closeApi?.(); });

test("decorações mantêm uma imagem enquanto carregam e ao voltar à home", async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    const pending = new Map<number, IdleRequestCallback>();
    let id = 0;
    window.requestIdleCallback = callback => { pending.set(++id, callback); return id; };
    window.cancelIdleCallback = request => { pending.delete(request); };
    document.addEventListener("release-banner-idle", () => {
      for (const callback of pending.values()) callback({ didTimeout: false, timeRemaining: () => 50 });
      pending.clear();
    });
  });
  await page.goto("/");
  for (const kind of ["croin", "crystal"]) {
    const banner = page.getByTestId(`${kind}-banner`);
    await expect(banner).toHaveAttribute("data-ready", "false");
    await expect(banner.locator("img")).toBeVisible();
    await expect.poll(() => banner.locator("img").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(banner.locator("canvas")).toHaveCount(0);
  }
  await page.evaluate(() => document.dispatchEvent(new Event("release-banner-idle")));
  for (const kind of ["croin", "crystal"]) {
    const banner = page.getByTestId(`${kind}-banner`);
    await expect(banner).toHaveAttribute("data-ready", "true", { timeout: 30000 });
    expect(await banner.locator("img").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  if (isMobile) {
    await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Jogos", exact: true }).click();
  } else {
    await page.getByRole("link", { name: "Jogos", exact: true }).first().click();
  }
  await expect(page).toHaveURL(/\/jogos/);
  // A returning scene must not wait for another idle callback.
  await page.evaluate(() => { window.requestIdleCallback = () => 0; });
  await page.goBack();
  for (const kind of ["croin", "crystal"]) {
    const banner = page.getByTestId(`${kind}-banner`);
    await expect(banner.locator("img")).toHaveAttribute("src", /^data:image\/png/);
    await expect(banner).toHaveAttribute("data-ready", "true", { timeout: 30000 });
  }
});
