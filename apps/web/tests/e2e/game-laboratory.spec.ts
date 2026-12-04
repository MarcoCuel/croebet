import { expect, test } from "@playwright/test";
import { defaultTableVisualSettings, tableVisualPresetSchema, type TableVisualPreset } from "@croebet/shared";
import { startPublicApi } from "../public-api-fixture";

let role: "admin" | "user" | null = "admin";
let preset: TableVisualPreset = { version: 0, settings: { ...defaultTableVisualSettings } };
let closeApi: (() => Promise<void>) | undefined;
test.beforeAll(async () => { closeApi = await startPublicApi(() => role ? { id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Tonho", displayName: "Tonho", role } : null, async (request, response) => {
  const path = new URL(request.url!, "http://fixture").pathname;
  if (path === "/api/v1/auth/csrf") { response.setHeader("Content-Type", "application/json"); response.end(JSON.stringify({ token: "test-csrf" })); return true; }
  if (path === "/api/v1/admin/games") {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ items: [] }));
    return true;
  }
  if (path !== "/api/v1/admin/table-visual-settings") return false;
  response.setHeader("Content-Type", "application/json");
  if (request.method === "PATCH") {
    let body = ""; for await (const chunk of request) body += chunk;
    const input = tableVisualPresetSchema.parse(JSON.parse(body));
    if (input.version !== preset.version) { response.statusCode = 409; response.end(JSON.stringify({ error: { message: "As configurações foram alteradas. Restaure antes de salvar." } })); return true; }
    preset = { ...input, version: input.version + 1 };
  }
  response.end(JSON.stringify(preset)); return true;
}); });
test.afterAll(async () => { await closeApi?.(); });
test.beforeEach(async ({context}) => {
  role = "admin";
  preset = { version: 0, settings: { ...defaultTableVisualSettings } };
  await context.addCookies([{name:"croebet-session",value:"laboratory-fixture",url:"http://127.0.0.1:3100"}]);
});

async function openSettings(page: import("@playwright/test").Page) {
  const button = page.getByRole("button", { name: "Configuração da mesa", exact: true });
  if (await button.getAttribute("aria-expanded") !== "true") await button.click();
}

async function openDeckMenu(page: import("@playwright/test").Page) {
  const count = page.getByTestId("laboratory-scene").getByRole("button", { name: "Comprar carta", exact: true });
  await count.focus(); await count.press("Shift+F10");
}

test("Laboratório 2D alterna a visão e configura as mesas dos três jogos", async ({ page }) => {
  await page.goto("/admin/jogos");
  await expect(page.getByRole("link", { name: "Laboratório 3D" })).toBeVisible();
  await page.getByRole("link", { name: "Laboratório 2D" }).click();
  await expect(page).toHaveURL("/admin/jogos/laboratorio-2d");

  const config = page.getByRole("button", { name: "Configuração da mesa" });
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  const gameAside = page.locator("[data-game-table-aside], [data-game-actions]");
  await expect(config).toHaveAttribute("aria-expanded", "false");
  await expect(panel).toHaveCount(0);
  await expect(gameAside).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Ações do turno" })).toHaveCount(0);

  const playfield = page.locator("[data-table-playfield]");
  const coupSeats = playfield.locator("[data-table-seat]");
  await expect(coupSeats).toHaveCount(4);
  expect(await coupSeats.evaluateAll(seats => seats.map(seat => {
    const style = seat.closest("li")!.style;
    return [style.gridRowStart, style.gridColumnStart];
  }))).toEqual([["2", "1"], ["1", "5"], ["2", "9"], ["3", "5"]]);
  await expect(page.getByRole("region", { name: "Sua mão" })).toHaveCount(0);

  await config.click();
  await expect(panel).toBeVisible();
  await panel.getByLabel("Visão").selectOption("player");
  await page.getByLabel("Sua vaga").selectOption("2");
  await page.getByLabel("Vez de jogar").selectOption("2");
  await page.getByLabel("Cartas na sua mão").selectOption("3");
  await expect(coupSeats).toHaveCount(3);
  const own = page.getByRole("region", { name: "Sua mão" });
  await expect(own.getByRole("group", { name: "Jogador Jogador 3" })).toHaveAttribute("aria-current", "true");
  await expect(own.locator("[data-coup-hidden]")).toHaveCount(3);

  await page.getByLabel("Jogo", { exact: true }).selectOption("solo");
  await page.getByLabel("Jogadores", { exact: true }).selectOption("10");
  await page.getByLabel("Cartas por adversário").selectOption("5");
  await page.getByLabel("Cartas no baralho").fill("42");
  await page.getByLabel("Mostrar carta no descarte").check();
  await expect(page.getByTestId("solo-table-scene")).toHaveAttribute("data-discard-count", "1");
  await expect(gameAside).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Cartas da sua vaga" })).toBeVisible();
  await expect(playfield.locator("[data-table-seat]")).toHaveCount(9);
  await expect(playfield.locator('[data-table-anchor="hand:0"] [data-table-hidden]')).toHaveCount(5);
  await expect(playfield.locator("[data-table-deck-count]")).toHaveText("42");

  await page.getByLabel("Jogo", { exact: true }).selectOption("love-letter");
  await expect(page.getByLabel("Jogadores", { exact: true })).toHaveValue("6");
  await expect(page.getByTestId("love-table-scene")).toBeVisible();
  await expect(gameAside).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Cartas da sua vaga" })).toBeVisible();
  await panel.getByRole("button", { name: "Reiniciar cenário" }).focus();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(config).toBeFocused();
  await expect(page.getByTestId("love-table-scene")).toBeVisible();
  await config.click();
  await page.getByRole("button", { name: "Reiniciar cenário" }).click();
  await expect(page.getByLabel("Visão")).toHaveValue("spectator");
  await expect(playfield.locator("[data-table-seat]")).toHaveCount(4);
});

test("Laboratório 2D exige acesso administrativo", async ({ page }) => {
  role = "user";
  await page.goto("/admin/jogos/laboratorio-2d");
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Laboratório 2D" })).toHaveCount(0);
});

test("hover dos oponentes recalcula a curvatura junto com a ampliação", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/admin/jogos/laboratorio");
  await expect(page.getByTestId("laboratory-scene").locator("canvas")).toBeVisible();
  const card = page.getByRole("button", { name: "Passar vez para Jogador 2 pelas cartas", exact: true }).first();
  const measure = () => card.evaluate(button => ({
    shadows: button.getAttribute("data-shadows"),
    scale: Number(button.getAttribute("data-scale")),
    curvature: Number(button.getAttribute("data-curvature")),
  }));
  await expect(card).toHaveAttribute("data-motion-phase", "settled");
  const before = await measure();
  expect(before.shadows).toBe("10,10,10");
  await card.focus();
  await expect.poll(async () => (await measure()).scale).toBeCloseTo(before.scale * 1.1, 5);
  expect((await measure()).curvature).not.toBe(before.curvature);
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).focus();
  await expect.poll(async () => (await measure()).scale).toBeCloseTo(before.scale, 5);
  await expect.poll(async () => (await measure()).curvature).toBe(before.curvature);
});

test("revelação gira a carta no lugar, sem repetir o arco de compra", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/admin/jogos/laboratorio");
  await expect(page.getByTestId("laboratory-scene").locator("canvas")).toBeVisible();
  await openSettings(page);
  await page.getByText("Cenários de teste", { exact: true }).click();
  const card = page.getByRole("button", { name: "Passar vez para Jogador 2 pelas cartas", exact: true }).first();
  const measure = () => card.evaluate(button => ({
    position: button.getAttribute("data-position"),
    angle: Number(button.getAttribute("data-reveal-angle")),
    frontVisible: button.getAttribute("data-front-visible") === "true",
  }));
  await expect.poll(async () => (await measure()).angle).toBeCloseTo(Math.PI, 5);
  const before = await measure();
  await page.getByRole("button", { name: "Revelar adversários: não", exact: true }).click();
  await expect.poll(async () => {
    const current = await measure();
    return current.angle > 0.05 && current.angle < Math.PI - 0.05;
  }, { intervals: [10] }).toBe(true);
  expect((await measure()).position).toBe(before.position);
  await expect.poll(async () => (await measure()).angle).toBe(0);
  expect((await measure()).frontVisible).toBe(true);
  expect((await measure()).position).toBe(before.position);
  await page.getByRole("button", { name: "Revelar adversários: sim", exact: true }).click();
  await expect.poll(async () => (await measure()).angle).toBeCloseTo(Math.PI, 5);
  expect((await measure()).frontVisible).toBe(false);
  expect((await measure()).position).toBe(before.position);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Revelar adversários: não", exact: true }).click();
  await expect.poll(async () => (await measure()).angle).toBe(0);
  expect((await measure()).frontVisible).toBe(true);
});

test("configuração interna preserva cenários e paginação sem reduzir a largura da mesa", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  const badge = page.getByTestId("local-seat");
  await expect(badge.getByText("Jogador 1", { exact: true })).toBeVisible();
  const sceneBox = (await scene.boundingBox())!, badgeBox = (await badge.boundingBox())!;
  expect(badgeBox.x - sceneBox.x).toBeLessThan(24);
  expect(sceneBox.y + sceneBox.height - badgeBox.y - badgeBox.height).toBeLessThan(24);
  await expect(page.locator("header").getByText("Laboratório de jogos", { exact: true })).toBeVisible();
  await expect(page.locator("header").getByText("Editar jogo", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Laboratório de jogos", exact: true })).toHaveClass("sr-only");
  await expect(page.locator("header").getByRole("link", { name: "Voltar para Jogos do admin", includeHidden: true })).toHaveAttribute("href", "/admin/jogos");
  await expect(page.getByRole("complementary", { name: "Configuração da mesa" })).toHaveCount(0);
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await expect(scene.getByRole("complementary")).toBeVisible();
  for (const name of ["Observar jogador", "Cartas na mão", "Vez do jogador", "Escala das cartas", "Curvatura do leque", "Curvatura dos adversários", "Largura dos assentos"]) await expect(page.getByLabel(name, { exact: true })).toHaveCount(0);
  await panel.getByText("Cenários de teste", { exact: true }).click();
  await panel.getByRole("button", { name: "50 cartas", exact: true }).click();
  await panel.getByLabel("Jogadores", { exact: true }).fill("6");
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await panel.getByRole("button", { name: "Reiniciar", exact: true }).click();
  await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  await expect(panel.getByLabel("Jogadores", { exact: true })).toHaveValue("6");
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  const handWindow = page.getByTestId("hand-window");
  const initial = await handWindow.textContent();
  await page.getByRole("button", { name: "Próximas", exact: true }).click();
  await expect(handWindow).not.toHaveText(initial!);
  await expect(handWindow).toHaveText(/^\d+–\d+ de 50$/);
  await expect(page.getByRole("button", { name: "Anteriores", exact: true })).toBeEnabled();
});

test("cor única das cartas numéricas é salva e restaurada no preset", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  await expect(page.getByTestId("laboratory-scene").locator("canvas")).toBeVisible();
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Cartas", { exact: true }).click();
  const color = panel.getByLabel("Cor dos números", { exact: true });
  await expect(color).toHaveValue("#ad158f");
  await color.fill("#239bd0");
  const background=panel.getByLabel("Cor do fundo",{exact:true});
  await background.fill("#283540");
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await color.fill("#f15b66");
  await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  await expect(color).toHaveValue("#239bd0");
  await expect(background).toHaveValue("#283540");
  expect(preset.settings.numberCardBackground).toBe("#283540");
});

test("visitantes e contas comuns não acessam o laboratório", async ({ page }) => {
  for (const next of ["user", null] as const) {
    role = next;
    await page.goto("/admin/jogos/laboratorio");
    await expect(page.getByRole("heading", { name: "Laboratório de jogos" })).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(0);
  }
});


test("comprar e descartar pelo 3D, abrir contexto e operar por teclado", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  const canvas = scene.locator("canvas");
  await expect(canvas).toBeVisible();
  // Project the deck into the canvas, then click the purchased card's rendered interaction point.
  const { OrthographicCamera, Vector3 } = await import("three");
  const { resolveTableLayout } = await import("../../three/table/adaptive-layout");
  const { defaultSettings: settings } = await import("../../features/games/laboratory/model");
  const box = (await canvas.boundingBox())!;
  expect(Number(await canvas.getAttribute("width"))).toBeGreaterThanOrEqual(box.width * 1.45);
  const request = { players: settings.players, viewer: 0, counts: settings.counts, width: box.width, height: box.height,
    angle: settings.angle, deck: [settings.deckX, 0.035, settings.deckZ] as [number, number, number] };
  const { fit, deckPosition } = resolveTableLayout(request);
  const camera = new OrthographicCamera(fit.left, fit.right, fit.top, fit.bottom, 0.1, 250);
  camera.position.fromArray(fit.position); camera.lookAt(...fit.target); camera.updateMatrixWorld();
  const screen = (position: [number, number, number]) => {
    const point = new Vector3(...position).project(camera);
    return { x: box.x + (point.x + 1) / 2 * box.width, y: box.y + (1 - point.y) / 2 * box.height };
  };
  await expect(scene.getByRole("button", { name: "Comprar carta", exact: true })).toBeVisible();
  const deck = screen([deckPosition[0], 0.035 + 103 * settings.pileHeight + 0.0022, deckPosition[2]]);
  await page.mouse.click(deck.x, deck.y);
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 103 · Descarte: 0");
  const bought = scene.locator('[data-card-id="deck:103"]');
  await expect(bought).toHaveAttribute("data-motion-phase", "settled");
  await expect(bought).toHaveAttribute("data-interaction-point", /^[\d.]+,[\d.]+$/);
  const point = (await bought.getAttribute("data-interaction-point"))!.split(",").map(Number);
  await canvas.scrollIntoViewIfNeeded();
  const card = (await canvas.boundingBox())!;
  const click = { x: card.x + point[0] * card.width, y: card.y + point[1] * card.height };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, click)).toBe("CANVAS");
  await page.mouse.click(click.x, click.y);
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 103 · Descarte: 1");
  await openDeckMenu(page);
  await expect(page.getByRole("menuitem", { name: "Embaralhar deck", exact: true })).toBeVisible();
  await page.getByRole("menuitem", { name: "Embaralhar deck", exact: true }).click();
  await expect(page.getByRole("status",{name:"Mensagens do laboratório",exact:true})).toHaveText("Deck embaralhado.");
  const accessibleCard = scene.getByRole("button", { name: "Descartar carta 6, posição 7", exact: true });
  await accessibleCard.focus(); await accessibleCard.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Virar carta", exact: true }).click();
  await expect(page.getByRole("status",{name:"Mensagens do laboratório",exact:true})).toHaveText("Carta virada.");
  await accessibleCard.focus(); await accessibleCard.press("Enter");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 103 · Descarte: 2");
  await scene.getByRole("button", { name: "Passar vez para Jogador 2", exact: true }).click();
  await expect(scene.getByRole("button", { name: "Passar vez para Jogador 2", exact: true })).toContainText("Vez deste jogador");
});

test("menu do deck permite distribuir, trocar e recolher sem botões externos", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await openDeckMenu(page);
  await page.getByRole("menuitem", { name: "Distribuir cartas", exact: true }).click();
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 100 · Descarte: 0");
  const card = scene.getByRole("button", { name: "Descartar carta 0, posição 1", exact: true });
  await card.focus(); await card.press("Shift+F10");
  await page.getByRole("menuitem", { name: "Trocar com", exact: true }).click();
  await page.getByRole("menuitem", { name: "Jogador 2", exact: true }).click();
  await expect(page.getByRole("status",{name:"Mensagens do laboratório",exact:true})).toHaveText("Cartas trocadas.");
  await openDeckMenu(page);
  await page.getByRole("menuitem", { name: "Recolher cartas", exact: true }).click();
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 132 · Descarte: 0");
  await expect(scene.getByRole("button", { name: /^Descartar carta/ })).toHaveCount(0);
  await expect(scene.getByRole("alert")).toHaveCount(0);
});


test("iluminação e sombras podem ser ajustadas, salvas e restauradas dentro da prévia", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Iluminação", { exact: true }).click();
  const exposure = panel.getByRole("slider", { name: /^Exposição/ });
  await exposure.focus(); await exposure.press("Home");
  await expect(exposure).toHaveValue("0.5");
  await panel.getByText("Sombras", { exact: true }).click();
  const softness = panel.getByRole("slider", { name: /^Suavidade da sombra/ });
  await softness.focus(); await softness.press("End");
  await expect(softness).toHaveValue("12");
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await panel.getByRole("button", { name: "Restaurar iluminação", exact: true }).click();
  await expect(exposure).toHaveValue("1");
  await expect(softness).toHaveValue("6");
  await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  await expect(exposure).toHaveValue("0.5");
  await expect(softness).toHaveValue("12");
  await panel.getByRole("button", { name: "Sombras: ativadas", exact: true }).click();
  await expect(softness).toBeDisabled();
  await expect(panel.getByRole("slider", { name: /^Intensidade da sombra/ })).toBeDisabled();
});


test("catálogo usa título e retorno ao laboratório no navbar", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio/love-letter");
  await expect(page.locator("header").getByText("Cartas do Love Letter", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cartas do Love Letter", exact: true })).toHaveClass("sr-only");
  await expect(page.locator("header").getByRole("link", { name: "Voltar ao laboratório", includeHidden: true })).toHaveAttribute("href", "/admin/jogos/laboratorio");
});


test("deck pode ser arrastado e salvo, sem comprar nem ultrapassar a área visível", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene"), canvas = scene.locator("canvas");
  const grip = scene.getByRole("button", { name: "Comprar carta", exact: true });
  await expect(grip).toBeVisible();
  await scene.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const { OrthographicCamera, Vector3 } = await import("three");
  const { resolveTableLayout } = await import("../../three/table/adaptive-layout");
  const { defaultSettings: settings } = await import("../../features/games/laboratory/model");
  const { fit, deckPosition } = resolveTableLayout({ players: settings.players, viewer: 0, counts: settings.counts,
    width: box.width, height: box.height, angle: settings.angle, deck: [settings.deckX, 0.035, settings.deckZ], deckRotation: settings.deckRotation });
  const camera = new OrthographicCamera(fit.left, fit.right, fit.top, fit.bottom, 0.1, 250);
  camera.position.fromArray(fit.position); camera.lookAt(...fit.target); camera.updateMatrixWorld();
  const point = new Vector3(deckPosition[0], 0.035 + 103 * settings.pileHeight + 0.0022, deckPosition[2]).project(camera);
  const x = box.x + (point.x + 1) / 2 * box.width, y = box.y + (1 - point.y) / 2 * box.height;
  const before = (await grip.boundingBox())!;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 8 }); await page.mouse.up();
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
  await expect.poll(async () => (await grip.boundingBox())!.x).toBeGreaterThan(before.x + 40);
  await page.mouse.click(x + 60, y + 40);
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 103 · Descarte: 0");
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await expect(panel.getByLabel("Rotação do deck", { exact: true })).toHaveCount(0);
  await expect(scene.getByRole("button", { name: "Mover deck", exact: true })).toHaveCount(0);
  await expect(scene.getByRole("button", { name: "Ações do deck", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  const rotation = scene.getByRole("button", { name: "Rotacionar deck", exact: true });
  await rotation.focus(); await rotation.press("ArrowLeft");
  const savedRotation = await scene.locator(`[id="${await rotation.getAttribute("aria-describedby")}"]`).textContent();
  await openSettings(page);
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  const saved = (await grip.boundingBox())!;
  await grip.focus(); await grip.press("Shift+ArrowLeft");
  await expect.poll(async () => (await grip.boundingBox())!.x).toBeLessThan(saved.x - 15);
  await openSettings(page);
  await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  await expect(rotation).toHaveAccessibleDescription(savedRotation!);
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  await expect.poll(async () => Math.abs((await grip.boundingBox())!.x - saved.x)).toBeLessThan(2);
  const frame = (await scene.boundingBox())!;
  for (const key of ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) {
    await grip.focus();
    for (let i = 0; i < 70; i++) await grip.press(`Shift+${key}`);
    const controls = (await grip.boundingBox())!;
    expect(controls.x).toBeGreaterThanOrEqual(frame.x);
    expect(controls.y).toBeGreaterThanOrEqual(frame.y);
    expect(controls.x + controls.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(controls.y + controls.height).toBeLessThanOrEqual(frame.y + frame.height);
    await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(grip).toBeVisible();
});

test("layout se adapta sozinho ao mudar participantes, cartas e largura", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await expect(panel.getByText("Layout automático conforme cartas, jogadores e espaço disponível.")).toBeVisible();
  await panel.getByLabel("Jogadores", { exact: true }).fill("12");
  await panel.getByText("Cenários de teste", { exact: true }).click();
  await panel.getByRole("button", { name: "50 cartas", exact: true }).click();
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  const handWindow = page.getByTestId("hand-window");
  await expect(handWindow).toHaveText(/^\d+–\d+ de 50$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(handWindow).toHaveText(/^\d+–\d+ de 50$/);
  await page.getByRole("button", { name: "Próximas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Anteriores", exact: true })).toBeEnabled();
  const card = page.getByRole("button", { name: /^Descartar carta/ }).first();
  await card.focus(); await card.press("Enter");
  await expect(handWindow).toHaveText(/^\d+–\d+ de 49$/);
  await expect(page.getByTestId("laboratory-scene").getByRole("alert")).toHaveCount(0);
});


test("descarte tem controles locais de movimento, rotação e tamanho sem sobrepor os jogadores", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  const card = scene.getByRole("button", { name: "Descartar carta 6, posição 7", exact: true });
  await card.focus(); await card.press("Enter");
  const rotate = scene.getByRole("button", { name: "Rotacionar descarte", exact: true });
  const resize = scene.getByRole("button", { name: "Redimensionar descarte", exact: true });
  await rotate.focus(); await rotate.press("ArrowRight");
  await expect(rotate).toHaveAccessibleDescription("Rotação atual: 5 graus.");
  await resize.focus(); await resize.press("ArrowRight");
  await expect(resize).toHaveAccessibleDescription("Tamanho atual: 105%.");
  for (let i = 0; i < 20; i++) await resize.press("Alt+ArrowDown");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 1");
  const frame = (await scene.boundingBox())!, control = (await resize.boundingBox())!;
  expect(control.x).toBeGreaterThan(frame.x + frame.width * 0.2);
  expect(control.x + control.width).toBeLessThan(frame.x + frame.width * 0.8);
  expect(control.y + control.height).toBeLessThan(frame.y + frame.height * 0.8);
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  await resize.focus(); await resize.press("ArrowRight");
  await openSettings(page); await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  // The empty discard remains visible and editable after restoring the configuration.
  await expect(scene.getByRole("button", { name: "Mover descarte", exact: true })).toBeVisible();
  await expect(scene.getByRole("button", { name: "Redimensionar descarte", exact: true })).toHaveAccessibleDescription("Tamanho atual: 105%.");
});


test("laboratório oferece Neutras, Love Letter e Solo com as artes originais", async ({ page }) => {
  const loaded = new Set<string>();
  page.on("response", response => { if (response.ok() && response.url().includes("/games/love-letter/")) loaded.add(new URL(response.url()).pathname); });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  await openSettings(page);
  await page.getByRole("button", { name: "Love Letter", exact: true }).click();
  await expect.poll(() => ["card", "0", "9"].every(card => loaded.has(`/games/love-letter/${card}.webp`))).toBe(true);
  const choices = page.getByRole("group", { name: "Arte das cartas" });
  await expect(choices.getByRole("button")).toHaveText(["Neutras", "Love Letter", "Solo"]);
  await expect(scene).toHaveAttribute("data-artwork-mode", "love-letter");
  await expect(choices.getByRole("button", { name: "Love Letter", exact: true })).toHaveAttribute("aria-pressed", "true");
  await choices.getByRole("button", { name: "Solo", exact: true }).click();
  await expect(scene).toHaveAttribute("data-artwork-mode", "solo");
  await expect(choices.getByRole("button", { name: "Solo", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(choices.getByRole("button", { name: "Love Letter", exact: true })).toHaveAttribute("aria-pressed", "false");
  await choices.getByRole("button", { name: "Neutras", exact: true }).click();
  await expect(scene).toHaveAttribute("data-artwork-mode", "neutral");
  await expect(choices.getByRole("button", { name: "Neutras", exact: true })).toHaveAttribute("aria-pressed", "true");
});


test("arco acompanha resize de telas largas preservando a altura e a mão local", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1800, height: 800 });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  const right = scene.getByRole("button", { name: "Passar vez para Jogador 2", exact: true });
  const left = scene.getByRole("button", { name: "Passar vez para Jogador 4", exact: true });
  const measure = async () => {
    const box = (await scene.boundingBox())!;
    const r = (await right.boundingBox())!, l = (await left.boundingBox())!;
    return { span: r.x - l.x, fraction: (r.x - l.x) / box.width, height: box.height };
  };
  await expect.poll(async () => (await measure()).fraction).toBeGreaterThan(0.6);
  const before = await measure();
  await page.setViewportSize({ width: 3440, height: 800 });
  await expect.poll(async () => (await measure()).span).toBeGreaterThan(before.span * 1.6);
  expect((await measure()).fraction).toBeGreaterThan(0.7);
  expect((await measure()).height).toBeCloseTo(before.height, 0);
  await expect(page.getByTestId("local-seat")).toBeVisible();
  await page.setViewportSize({ width: 1800, height: 800 });
  await expect.poll(async () => Math.abs((await measure()).span - before.span)).toBeLessThan(2);
});

test("tamanhos das mãos usam multiplicadores independentes e entram na configuração salva", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  await expect(page.getByTestId("laboratory-scene").locator("canvas")).toBeVisible();
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Cartas", { exact: true }).click();
  const local = panel.getByRole("slider", { name: /^Suas cartas/ });
  const opponents = panel.getByRole("slider", { name: /^Cartas dos oponentes/ });
  const curve = panel.getByRole("slider", { name: /^Curvatura da sua mão/ });
  await expect(local).toHaveValue("1"); await expect(opponents).toHaveValue("1");
  await local.focus(); await local.press("End");
  await opponents.focus(); await opponents.press("Home");
  await curve.focus(); await curve.press("Home");
  await expect(curve).toHaveValue("0");
  await expect(local).toHaveValue("1.5"); await expect(opponents).toHaveValue("0.5");
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await panel.getByRole("button", { name: "Restaurar ajustes das cartas", exact: true }).click();
  await expect(local).toHaveValue("1"); await expect(opponents).toHaveValue("1");
  await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
  await expect(local).toHaveValue("1.5"); await expect(opponents).toHaveValue("0.5");
  await expect(curve).toHaveValue("0");
});


test("paginar cartas já compradas não repete a entrada pelo baralho", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Cenários de teste", { exact: true }).click();
  await panel.getByRole("button", { name: "50 cartas", exact: true }).click();
  await page.getByRole("button", { name: "Configuração da mesa", exact: true }).click();
  await scene.getByRole("button", { name: "Comprar carta", exact: true }).click();
  const bought = scene.getByRole("button", { name: "Descartar carta 3, posição 51", exact: true });
  await expect(bought).toHaveAttribute("data-motion-phase", "settled");
  const settledPosition = await bought.getAttribute("data-position");
  await page.getByRole("button", { name: "Anteriores", exact: true }).click();
  await expect(bought).toHaveCount(0);
  await page.getByRole("button", { name: "Próximas", exact: true }).click();
  await expect(bought).toBeAttached();
  await expect(bought).toHaveAttribute("data-motion-replayed", "true");
  await expect(bought).toHaveAttribute("data-motion-phase", "settled");
  await expect(bought).toHaveAttribute("data-position", settledPosition!);
  const card = (await bought.boundingBox())!, frame = (await scene.boundingBox())!;
  expect(card.y).toBeGreaterThan(frame.y + frame.height * 0.6);
});


test("hover e foco deslocam a carta para cima no leque", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  const card = scene.getByRole("button", { name: "Descartar carta 3, posição 4", exact: true });
  await expect(card).toBeAttached();
  const center = async () => {
    const bounds = (await card.boundingBox())!, frame = (await scene.boundingBox())!;
    return { x: bounds.x + bounds.width / 2 - frame.x, y: bounds.y + bounds.height / 2 - frame.y };
  };
  const before = await center();
  await card.focus();
  await expect.poll(async () => Math.abs((await center()).x - before.x)).toBeLessThan(2);
  await expect.poll(async () => before.y - (await center()).y).toBeGreaterThan(4);
  await scene.getByRole("button", { name: "Comprar carta", exact: true }).focus();
  await expect.poll(async () => Math.abs((await center()).y - before.y)).toBeLessThan(2);
});


test("distribuição segue a vez ativa e anima a mão local na sua posição da sequência", async ({ page }) => {
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  await scene.getByRole("button", { name: "Passar vez para Jogador 2", exact: true }).click();
  await openDeckMenu(page);
  await page.getByRole("menuitem", { name: "Distribuir cartas", exact: true }).click();
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 100 · Descarte: 0");
  // The local player receives the fourth card when the deal begins at seat 1.
  const fourth = scene.getByRole("button", { name: "Descartar carta 0, posição 8", exact: true });
  await expect(fourth).toHaveAttribute("data-motion-phase", "delayed");
  await expect(fourth).toHaveAttribute("data-motion-phase", "running");
  await expect(fourth).toHaveAttribute("data-motion-phase", "settled");
  const frame = (await scene.boundingBox())!;
  await expect.poll(async () => (await fourth.boundingBox())!.y, { timeout: 5000 }).toBeGreaterThan(frame.y + frame.height * 0.6);
});

test("cenários mistos expõem cartas junto ao dono e usam a mão como escolha temporária", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  await expect(scene.locator("canvas")).toBeVisible();
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Cenários de teste", { exact: true }).click();
  await panel.getByRole("button", { name: "Mãos ocultas e cartas expostas", exact: true }).click();
  await expect(scene).toHaveAttribute("data-exposed-count", "12");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
  await panel.getByRole("button", { name: "Escolher cartas de outras mãos", exact: true }).click();
  await expect(scene).toHaveAttribute("data-choice", "true");
  await panel.getByRole("button", { name: "Encerrar escolha", exact: true }).click();
  await expect(scene).toHaveAttribute("data-choice", "false");
  await expect(scene).toHaveAttribute("data-exposed-count", "12");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
});


test("descarte vazio pode ser movido e ajustado antes de receber cartas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  const move = scene.getByRole("button", { name: "Mover descarte", exact: true });
  await expect(move).toBeVisible();
  const before = (await move.boundingBox())!;
  await move.focus(); await move.press("ArrowRight");
  await expect.poll(async () => (await move.boundingBox())!.x).toBeGreaterThan(before.x + 2);
  const start = (await move.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down(); await page.mouse.move(start.x + start.width / 2 + 20, start.y + start.height / 2, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await move.boundingBox())!.x).toBeGreaterThan(start.x + 5);
  const rotate = scene.getByRole("button", { name: "Rotacionar descarte", exact: true });
  await rotate.focus(); await rotate.press("ArrowRight");
  await expect(rotate).toHaveAccessibleDescription("Rotação atual: 5 graus.");
  const resize = scene.getByRole("button", { name: "Redimensionar descarte", exact: true });
  await resize.focus(); await resize.press("ArrowRight");
  await expect(resize).toHaveAccessibleDescription("Tamanho atual: 105%.");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
});

test("cartas dos adversários também selecionam o jogador sem descartar suas cartas", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/admin/jogos/laboratorio");
  const scene = page.getByTestId("laboratory-scene");
  const cards = scene.getByRole("button", { name: "Passar vez para Jogador 2 pelas cartas", exact: true });
  // Selecting a hidden card selects its owner, preserving hidden information.
  await expect.poll(() => cards.count()).toBeGreaterThan(0);
  await cards.last().focus(); await cards.last().press("Enter");
  await expect(scene.getByRole("button", { name: "Passar vez para Jogador 2", exact: true })).toContainText("Vez deste jogador");
  await expect(scene).toHaveAttribute("aria-label", "Mesa 3D de teste · Deck: 104 · Descarte: 0");
});


test("padrão global persiste em outro navegador e reiniciar só publica ao salvar", async ({ page, browser }) => {
  await page.goto("/admin/jogos/laboratorio");
  await openSettings(page);
  const panel = page.getByRole("complementary", { name: "Configuração da mesa" });
  await panel.getByText("Cartas", { exact: true }).click();
  const scale = panel.getByRole("slider", { name: /^Suas cartas/ });
  await scale.focus(); await scale.press("End");
  await panel.getByRole("button", { name: "Salvar configuração", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").getByText("Configuração salva para o laboratório.", { exact: true })).toBeVisible();
  expect(preset.settings.localCardScale).toBe(1.5);
  expect("players" in preset.settings).toBe(false);
  const other = await browser.newContext();
  try {
    await other.addCookies([{ name: "croebet-session", value: "another-browser", url: "http://127.0.0.1:3100" }]);
    const second = await other.newPage();
    await second.goto("http://127.0.0.1:3100/admin/jogos/laboratorio");
    await openSettings(second);
    const settings = second.getByRole("complementary", { name: "Configuração da mesa" });
    await settings.getByText("Cartas", { exact: true }).click();
    await expect(settings.getByRole("slider", { name: /^Suas cartas/ })).toHaveValue("1.5");
    await settings.getByRole("button", { name: "Reiniciar", exact: true }).click();
    expect(preset.settings.localCardScale).toBe(1.5);
    await settings.getByRole("button", { name: "Salvar configuração", exact: true }).click();
    await expect(second.locator("[data-sonner-toast]").getByText("Configuração salva para o laboratório.", { exact: true })).toBeVisible();
    expect(preset.settings.localCardScale).toBe(1);
    await panel.getByRole("button", { name: "Restaurar configuração", exact: true }).click();
    await expect(scale).toHaveValue("1");
  } finally { await other.close(); }
});
