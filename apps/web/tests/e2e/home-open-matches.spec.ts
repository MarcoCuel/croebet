import { lobbySchema } from "@croebet/shared";
import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";
import { fixtureUser, matchesFixture, matchUsers } from "../matches-api-fixture";

let fixture: ReturnType<typeof matchesFixture>;
let close: (() => Promise<void>) | undefined;
const code = "AABBCCDDEEFF";
test.beforeEach(async ({ context }) => {
  fixture = matchesFixture();
  const host = matchUsers[1];
  fixture.states.set(code, { room: lobbySchema.parse({
    id: host.id, code, game: "flip7", rulesVersion: 1, version: 1,
    status: "lobby", state: null, hostId: host.id, capacity: 4,
    options: { mode: "classic", brutal: false }, entryAmount: 10,
    participants: [{ userId: host.id, username: host.username, displayName: host.displayName, avatarUrl: null, equippedHatUrl: "/croin.png", seat: 0 }],
  }), frames: [] });
  close = await startPublicApi(fixtureUser, fixture.handler, fixture.attach);
  await context.addCookies([{ name: "croebet-session", value: "game-fixture-marco", url: "http://127.0.0.1:3100" }]);
});
test.afterEach(async ({ context }) => { try { await context.close(); } finally { await close?.(); } });

test("home entra na sala diretamente e preserva o aceite existente de Croins", async ({ page }) => {
  await page.goto("/");
  const section = page.getByRole("region", { name: "Partidas abertas" });
  await expect(section.getByTitle("Entrada: 10 Croins")).toBeVisible();
  await expect(section.getByLabel("1 de 4 lugares ocupados")).toBeVisible();
  await expect(section.getByRole("list", { name: "Vagas do lobby" }).getByRole("listitem")).toHaveCount(4);
  await expect(section.getByLabel("Disponível, vaga 2", { exact: true })).toBeVisible();
  await expect(section.locator('[data-slot="avatar-hat"]')).toBeVisible();
  await section.getByRole("button", { name: "Entrar · 10 Croins", exact: true }).click();
  // The first visit compiles the game route in the disposable dev server.
  await expect(page).toHaveURL(new RegExp(`partida=${code}`), { timeout: 15000 });
  await expect(page.getByRole("region", { name: "Salas e partidas" })).toBeVisible();
  const room = fixture.states.get(code)!.room;
  expect(room.participants.some(person => person.userId === matchUsers[0].id)).toBe(true);
  expect(room.status === "lobby" && room.confirmedUserIds).toContain(matchUsers[0].id);
  expect(room.potTotal).toBe(0);
  await page.goto("/");
  await expect(section.getByRole("button", { name: "Voltar à sala" })).toBeVisible();
  const saved = fixture.states.get(code)!;
  saved.room = lobbySchema.parse({ ...saved.room, version: saved.room.version + 1, entryAmount: 20, confirmedUserIds: [matchUsers[1].id] });
  await section.getByRole("button", { name: "Voltar à sala" }).click();
  await expect(page.getByRole("button", { name: /Confirmar entrada.*20 Croins/ })).toBeVisible();
});

test("home oculta a seção quando não há salas elegíveis", async ({ page }) => {
  const saved = fixture.states.get(code)!;
  saved.room = lobbySchema.parse({ ...saved.room, entryAmount: 0 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Partidas abertas" })).toBeVisible();
  await expect(page.getByText("Grátis", { exact: true })).toHaveCount(0);
  const section = page.getByRole("region", { name: "Partidas abertas" });
  const card = section.locator('[data-slot="card"]');
  const cover = await card.locator("[title]").first().boundingBox();
  const seats = await card.getByRole("list", { name: "Vagas do lobby" }).boundingBox();
  const button = await card.getByRole("button", { name: "Entrar", exact: true }).boundingBox();
  expect(cover && seats && button).toBeTruthy();
  expect(Math.abs((seats!.y + seats!.height / 2) - (button!.y + button!.height / 2))).toBeLessThan(2);
  if (test.info().project.name === "desktop") {
    const sectionBounds = await section.boundingBox();
    const cardBounds = await card.boundingBox();
    // The wide home uses two columns even when only one room is available.
    if (page.viewportSize()!.width >= 1280) expect(cardBounds!.width / sectionBounds!.width).toBeCloseTo(0.5, 1);
  }
  await page.getByRole("region", { name: "Partidas abertas" }).screenshot({ path: `/tmp/croebet-home-lobby-${test.info().project.name}.png` });
  fixture.states.clear();
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Partidas abertas" })).toHaveCount(0);
  fixture.states.set(code, saved);
  saved.room = lobbySchema.parse({ ...saved.room, development: true });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Partidas abertas" })).toHaveCount(0);
  saved.room = lobbySchema.parse({ ...saved.room, development: false, capacity: 2, participants: [
    saved.room.participants[0], { userId: "93089d02-0b34-4b78-9d3e-f2679c190b99", username: "Outro", displayName: "Outro", avatarUrl: null, seat: 1 },
  ] });
  await page.reload();
  await expect(page.getByRole("region", { name: "Partidas abertas" })).toHaveCount(0);
});
