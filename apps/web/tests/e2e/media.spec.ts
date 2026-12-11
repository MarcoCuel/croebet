import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { defaultSeoSettings, type MediaFolder, type MediaItem } from "@croebet/shared";
import { expect, test } from "@playwright/test";
const user = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Admin", displayName: "Admin", role: "admin" };
const item: MediaItem = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5c", url: "/api/v1/media/93089d02-0b34-4b78-9d3e-f2679c190b5c.webp", name: "capa.png", title: "", description: "", width: 600, height: 300, bytes: 1024, createdAt: "2026-11-20T12:00:00Z" };
const fullGallery = [item, ...Array.from({ length: 23 }, (_, index) => ({
  ...item,
  id: `93089d02-0b34-4b78-9d3e-${String(index).padStart(12, "0")}`,
  name: `imagem-${index + 1}.png`,
}))];
const extraImage = { ...item, id: "93089d02-0b34-4b78-9d3e-f2679c190b5d", name: "segunda-pagina.png" };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
let items: MediaItem[] = [];
let folders: MediaFolder[] = [];
let settings = structuredClone(defaultSeoSettings);
let savedGame: Record<string, unknown> | null = null;
let api: Server;
function respond(path: string, method = "GET", body: Record<string, unknown> = {}): { status: number; data: unknown } {
  const url = new URL(path, "http://localhost"); path = url.pathname;
  if (path === "/api/v1/seo") return { status: 200, data: defaultSeoSettings };
  if (path === "/api/v1/me") return { status: 200, data: { user } };
  if (path === "/api/v1/auth/csrf") return { status: 200, data: { token: "fixture" } };
  if (path === "/api/v1/navigation") return { status: 200, data: { main: [], footer: [] } };
  if (path === "/api/v1/economy") return { status: 200, data: { initialBalance: 30, dailyReward: 10, dailyResetTimeZone: "America/Sao_Paulo", suggestedBets: [1,5,10,50], defaultBet: 5 } };
  if (path === "/api/v1/rewards/daily") return { status: 200, data: { balance: 30, eligible: true, lastClaimAt: null, nextClaimAt: null, serverNow: new Date().toISOString() } };
  if (path === "/api/v1/admin/media") {
    if (method === "POST") {
      const id = randomUUID();
      const uploaded = { ...item, id, url: `/api/v1/media/${id}.webp`, name: url.searchParams.get("name") ?? item.name, folderId: url.searchParams.get("folderId") };
      items = [uploaded, ...items];
      return { status: 200, data: uploaded };
    }
    const folder = url.searchParams.get("folder");
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const filtered = items.filter(i => i.name.includes(url.searchParams.get("q") ?? "") &&
      (folder === null || (i.folderId ?? "unfiled") === folder));
    return { status: 200, data: { items: filtered.slice(offset, offset + 24), hasMore: filtered.length > offset + 24 } };
  }
  if (path === "/api/v1/admin/media/folders") {
    if (method === "POST") {
      const folder = { id: randomUUID(), name: String(body.name), parentId: body.parentId as string | null };
      folders = [...folders, folder];
      return { status: 200, data: folder };
    }
    return { status: 200, data: folders };
  }
  if (path.startsWith("/api/v1/admin/media/folders/") && method === "PATCH") {
    const id = path.split("/").at(-1);
    folders = folders.map(folder => folder.id === id ? { ...folder, name: String(body.name), parentId: body.parentId as string | null } : folder);
    return { status: 200, data: folders.find(folder => folder.id === id) };
  }
  if (path === "/api/v1/admin/media/location" && method === "PATCH") {
    const ids = body.ids as string[];
    items = items.map(item => ids.includes(item.id) ? { ...item, folderId: body.folderId as string | null } : item);
    return { status: 200, data: { ids } };
  }
  if (path === "/api/v1/admin/media/bulk-delete" && method === "POST") {
    const ids = body.ids as string[];
    items = items.filter(item => !ids.includes(item.id));
    return { status: 200, data: { ok: true } };
  }
  if (path === "/api/v1/admin/media/usages") {
    return { status: 200, data: (url.searchParams.get("ids") ?? "").split(",").map(id => ({
      id, labels: ["Capa · Teste", "Dixit · Baralho"], preservedForDixit: true, usedInDixitDeck: true,
    })) };
  }
  if (path.startsWith("/api/v1/admin/media/") && method === "PATCH") {
    const id = path.split("/").at(-1);
    items = items.map(value => value.id === id ? { ...value, ...body } : value);
    return { status: 200, data: items.find(value => value.id === id) };
  }
  if (path === "/api/v1/admin/seo") { if (method === "PATCH") settings = { ...settings, ...body, version: settings.version + 1 }; return { status: 200, data: settings }; }
  if (path === "/api/v1/admin/games" && method === "POST") { savedGame = body; return { status: 200, data: { ...body, id: item.id, version: 1 } }; }
  if (path === "/api/v1/admin/games") return { status: 200, data: { items: [] } };
  if (path === `/api/v1/admin/games/${item.id}` && savedGame) return { status: 200, data: { ...savedGame, id: item.id, version: 1 } };
  if (path === `/api/v1/admin/games/${item.id}/matches`) return { status: 200, data: { items: [], hasMore: false } };
  return { status: 404, data: {} };
}
test.beforeAll(async () => {
  api = createServer((request, response) => { const result = respond(request.url ?? ""); response.writeHead(result.status, { "content-type": "application/json" }); response.end(JSON.stringify(result.data)); });
  await new Promise<void>((resolve, reject) => { api.once("error", reject); api.listen(3201, "127.0.0.1", resolve); });
});
test.afterAll(async () => {
  if (!api?.listening) return;
  api.closeAllConnections();
  await new Promise<void>((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
});
test.beforeEach(async ({ page, context }) => {
  items = []; folders = []; savedGame = null; settings = structuredClone(defaultSeoSettings);
  await context.addCookies([{ name: "croebet-session", value: "media-test", url: "http://127.0.0.1:3100" }]);
  await page.route("**/api/v1/**", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname.startsWith("/api/v1/media/")) { await route.fulfill({ status: 200, contentType: "image/png", body: png }); return; }
    const body = request.headers()["content-type"]?.includes("application/json") ? request.postDataJSON() ?? {} : {};
    const result = respond(url.pathname + url.search, request.method(), body);
    await route.fulfill({ status: result.status, json: result.data });
  });
});
test("biblioteca envia, edita e informa a desvinculação antes de excluir imagens", async ({ page }) => {
  await page.goto("/admin/midia");
  await expect(page.getByText("Nenhuma mídia enviada.")).toBeVisible();
  await page.getByLabel("Enviar imagens", { exact: true }).setInputFiles({ name: "capa.png", mimeType: "image/png", buffer: png });
  await expect(page.getByLabel("Título")).toBeVisible();
  await page.getByLabel("Título").fill("Capa do jogo");
  await page.getByLabel("Descrição").fill("Uma capa");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Imagem atualizada.")).toBeVisible();
  await page.getByPlaceholder("Buscar imagens").fill("ausente");
  await expect(page.getByText("Nenhuma imagem encontrada.")).toBeVisible();
  await page.getByPlaceholder("Buscar imagens").fill("");
  await page.getByRole("button", { name: "Excluir imagem", exact: true }).click();
  await expect(page.getByText("A imagem será excluída da biblioteca. Confira o efeito nos usos abaixo.")).toBeVisible();
  await expect(page.getByText("Capa · Teste", { exact: true })).toBeVisible();
  await expect(page.getByText("A carta fica no baralho do Dixit para você substituir ou remover no editor.")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Selecionar capa.png" })).toBeVisible();
  await page.getByRole("button", { name: "Excluir imagem", exact: true }).click();
  await page.getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page.getByText("Nenhuma mídia enviada.")).toBeVisible();
});

test("biblioteca abre pastas pela URL e acompanha o histórico do navegador", async ({ page }) => {
  const cards = { id: randomUUID(), name: "Cartas", parentId: null };
  const dixit = { id: randomUUID(), name: "Dixit", parentId: cards.id };
  folders = [cards, dixit];
  items = [{ ...item, folderId: dixit.id }];

  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const breadcrumb = page.getByRole("navigation", { name: "Localização na biblioteca" });
  await gallery.getByRole("button", { name: "Cartas", exact: true }).click();
  await expect(page).toHaveURL(`/admin/midia?pasta=${cards.id}`);
  await gallery.getByRole("button", { name: "Dixit", exact: true }).click();
  await expect(page).toHaveURL(`/admin/midia?pasta=${dixit.id}`);
  await expect(gallery.getByRole("checkbox", { name: "Selecionar capa.png" })).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar imagens" }).fill("ausente");
  await page.goBack();
  await expect(breadcrumb.getByText("Cartas", { exact: true })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("searchbox", { name: "Buscar imagens" })).toHaveValue("");
  await page.goForward();
  await expect(gallery.getByRole("checkbox", { name: "Selecionar capa.png" })).toBeVisible();

  await page.reload();
  await expect(breadcrumb.getByText("Dixit", { exact: true })).toHaveAttribute("aria-current", "location");
  await expect(gallery.getByRole("checkbox", { name: "Selecionar capa.png" })).toBeVisible();
  await page.goto(`/admin/midia?pasta=${randomUUID()}`);
  await expect(page.getByText("Pasta não encontrada. Mostrando todas as imagens.")).toBeVisible();
  await breadcrumb.getByRole("button", { name: "Todas as imagens" }).click();
  await expect(page).toHaveURL("/admin/midia");
});

test("biblioteca carrega mais imagens ao se aproximar do fim e mantém a seleção", async ({ page }) => {
  items = [...fullGallery, extraImage];
  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const choices = gallery.getByRole("checkbox");
  await expect(choices).toHaveCount(24);
  await choices.first().check();

  const more = gallery.getByRole("button", { name: "Carregar mais", exact: true });
  await expect(more).not.toBeInViewport();
  await more.evaluate(button => window.scrollBy({
    top: button.getBoundingClientRect().top - window.innerHeight - 120,
    behavior: "instant",
  }));
  await expect(choices).toHaveCount(25);
  await expect(choices.first()).toBeChecked();
  await expect(gallery.getByRole("checkbox", { name: "Selecionar segunda-pagina.png" })).toBeAttached();
  await expect(more).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Buscar imagens" }).fill("segunda-pagina");
  await expect(choices).toHaveCount(1);
  await expect(choices.first()).toHaveAccessibleName("Selecionar segunda-pagina.png");
});

test("seletor carrega pela rolagem interna e permite repetir um lote que falhou", async ({ page }) => {
  items = [...fullGallery, extraImage];
  let nextRequests = 0;
  await page.route("**/api/v1/admin/media?*", async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("offset") === "24" && ++nextRequests === 1) {
      await route.fulfill({ status: 503, json: { error: { message: "Falha ao carregar o lote." } } });
      return;
    }
    await route.fallback();
  });
  await page.goto("/admin/jogos/novo");
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Selecionar imagem", exact: true });
  const gallery = dialog.getByRole("region", { name: "Grade de mídia" });
  const choices = gallery.getByRole("checkbox");
  await expect(choices).toHaveCount(24);
  expect(nextRequests).toBe(0);
  await gallery.evaluate(section => {
    section.scrollTop = section.scrollHeight - section.clientHeight - 120;
  });
  await expect(gallery.getByRole("alert")).toHaveText("Falha ao carregar o lote.");
  await expect(choices).toHaveCount(24);
  await gallery.getByRole("button", { name: "Tentar carregar mais" }).click();
  await expect(choices).toHaveCount(25);
  expect(nextRequests).toBe(2);
});

test("busca ocupa a linha e o aviso de envio acompanha a área visível da biblioteca", async ({ page }) => {
  items = fullGallery;
  await page.goto("/admin/midia");
  const search = page.getByRole("searchbox", { name: "Buscar imagens" });
  const upload = page.getByRole("button", { name: "Enviar imagens" });
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  await expect(gallery.getByRole("checkbox").last()).toBeAttached();
  const searchBounds = (await search.boundingBox())!;
  const uploadBounds = (await upload.boundingBox())!;
  expect(searchBounds.x + searchBounds.width).toBeLessThan(uploadBounds.x);
  expect(searchBounds.y + searchBounds.height / 2).toBeCloseTo(uploadBounds.y + uploadBounds.height / 2, 0);
  expect(searchBounds.width).toBeGreaterThan(uploadBounds.width);

  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["imagem"], "teste.png", { type: "image/png" }));
    return data;
  });
  await gallery.dispatchEvent("dragenter", { dataTransfer: transfer });
  const notice = page.getByRole("status").filter({ hasText: /^Solte as imagens para enviar$/ });
  await expect(notice).toBeInViewport({ ratio: 0.99 });
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(notice).toBeInViewport({ ratio: 0.99 });
  await expect(notice.getByText("Solte as imagens para enviar")).toBeInViewport({ ratio: 1 });
  const bounds = (await notice.boundingBox())!;
  const message = (await notice.getByText("Solte as imagens para enviar").boundingBox())!;
  expect(message.y + message.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 0);
  await gallery.dispatchEvent("dragleave", { dataTransfer: transfer });
  await expect(notice).toBeHidden();
  await transfer.dispose();
});

test("cria subpasta, seleciona por arraste, move imagens e envia ao destino aberto", async ({ page, context }, testInfo) => {
  items = fullGallery.slice(0, 2);
  const paths = items.map(item => item.url);
  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const sidebar = page.getByRole("navigation", { name: "Seções do admin" });
  await expect(sidebar.getByRole("link", { name: "Mídia", exact: true })).toBeVisible();
  await expect(sidebar.getByRole("button")).toHaveCount(0);
  const search = page.getByRole("searchbox", { name: "Buscar imagens" });
  await expect(search).toBeVisible();
  const rootSearch = (await search.boundingBox())!;
  async function createFolder(name: string) {
    await page.getByRole("button", { name: "Nova pasta", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Nova pasta" });
    await dialog.getByLabel("Nome da pasta").fill(name);
    await dialog.getByRole("button", { name: "Criar pasta" }).click();
    await expect(dialog).toBeHidden();
  }
  await createFolder("Dixit");
  await createFolder("Cartas");
  const breadcrumbs = page.getByRole("navigation", { name: "Localização na biblioteca" });
  await expect(breadcrumbs).toContainText("Dixit");
  await expect(breadcrumbs).toContainText("Cartas");
  const nestedSearch = (await search.boundingBox())!;
  expect(nestedSearch.x).toBeCloseTo(rootSearch.x, 0);
  expect(nestedSearch.y).toBeCloseTo(rootSearch.y, 0);
  expect(nestedSearch.width).toBeCloseTo(rootSearch.width, 0);
  await breadcrumbs.getByRole("button", { name: "Todas as imagens" }).click();

  const first = gallery.getByRole("checkbox", { name: "Selecionar capa.png" });
  const second = gallery.getByRole("checkbox", { name: "Selecionar imagem-1.png" });
  await first.scrollIntoViewIfNeeded();
  const a = (await first.boundingBox())!;
  const b = (await second.boundingBox())!;
  const start = { x: a.x + a.width / 2, y: a.y + 30 };
  const end = { x: b.x + b.width / 2, y: b.y + 30 };
  if (testInfo.project.name === "mobile") {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    await expect(first).toBeChecked();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [end] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await expect(page.getByText("2 imagens selecionadas", { exact: true })).toBeVisible();

  const selection = page.getByRole("group", { name: "Seleção de mídia" });
  await selection.getByRole("button", { name: "Ações da seleção" }).click();
  await page.getByRole("menuitem", { name: "Mover para…" }).click();
  const move = page.getByRole("dialog", { name: "Mover 2 imagens" });
  await move.getByRole("button", { name: "Dixit", exact: true }).click();
  await move.getByRole("button", { name: "Cartas", exact: true }).click();
  await move.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(move).toBeHidden();
  expect(items.map(item => item.url)).toEqual(paths);
  await page.getByRole("button", { name: "Pastas", exact: true }).click();
  const adminFolders = page.getByRole("dialog", { name: "Pastas" });
  await adminFolders.getByRole("button", { name: "Expandir Dixit" }).click();
  await adminFolders.getByRole("button", { name: "Cartas", exact: true }).click();
  await expect(adminFolders).toBeHidden();
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await page.getByLabel("Enviar imagens", { exact: true }).setInputFiles({ name: "carta-nova.png", mimeType: "image/png", buffer: png });
  await expect(gallery.getByRole("checkbox", { name: "Selecionar carta-nova.png" })).toBeVisible();
  expect(items.find(item => item.name === "carta-nova.png")?.folderId).toBe(folders.find(folder => folder.name === "Cartas")?.id);

  await page.goto("/admin/jogos/novo");
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).first().click();
  const picker = page.getByRole("dialog", { name: "Selecionar imagem" });
  await picker.getByRole("button", { name: "Pastas", exact: true }).click();
  const tree = page.getByRole("dialog", { name: "Pastas" });
  await tree.getByRole("button", { name: "Expandir Dixit" }).click();
  await tree.getByRole("button", { name: "Cartas", exact: true }).click();
  await expect(picker.getByRole("checkbox", { name: "Selecionar carta-nova.png" })).toBeVisible();
});

test("abre subpastas na grade e move a pasta pelo checkbox sem abri-la", async ({ page }) => {
  const cards = { id: randomUUID(), name: "Cards", parentId: null };
  const dixit = { id: randomUUID(), name: "Dixit", parentId: cards.id };
  const archive = { id: randomUUID(), name: "Arquivo", parentId: null };
  folders = [archive, cards, dixit];
  items = [{ ...item, folderId: cards.id }, { ...extraImage, folderId: dixit.id }];

  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const breadcrumbs = page.getByRole("navigation", { name: "Localização na biblioteca" });
  await gallery.getByRole("button", { name: "Cards", exact: true }).click();
  const subfolder = gallery.getByRole("button", { name: "Dixit", exact: true });
  await expect(subfolder).toBeVisible();
  await expect(gallery.getByRole("checkbox", { name: "Selecionar capa.png" })).toBeVisible();
  await expect(gallery.getByRole("checkbox", { name: "Selecionar segunda-pagina.png" })).toBeHidden();
  await subfolder.click();
  await expect(breadcrumbs.getByText("Dixit", { exact: true })).toHaveAttribute("aria-current", "location");
  await expect(gallery.getByRole("checkbox", { name: "Selecionar segunda-pagina.png" })).toBeVisible();
  await breadcrumbs.getByRole("button", { name: "Cards", exact: true }).click();

  const checkbox = gallery.getByRole("checkbox", { name: "Selecionar pasta Dixit" });
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  await expect(breadcrumbs.getByText("Cards", { exact: true })).toHaveAttribute("aria-current", "location");
  const selection = page.getByRole("group", { name: "Seleção de mídia" });
  await selection.getByRole("button", { name: "Ações da seleção" }).click();
  await page.getByRole("menuitem", { name: "Mover para…" }).click();
  const move = page.getByRole("dialog", { name: "Mover pasta" });
  await move.getByRole("button", { name: "Arquivo", exact: true }).click();
  await move.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(move).toBeHidden();
  await expect(subfolder).toBeHidden();
  await breadcrumbs.getByRole("button", { name: "Todas as imagens" }).click();
  await gallery.getByRole("button", { name: "Arquivo", exact: true }).click();
  await subfolder.click();
  await expect(gallery.getByRole("checkbox", { name: "Selecionar segunda-pagina.png" })).toBeVisible();
});

test("usa a barra inferior para limpar e excluir uma seleção feita com Shift", async ({ page }) => {
  items = fullGallery.slice(0, 5);
  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const choices = gallery.getByRole("checkbox");
  await expect(choices).toHaveCount(5);

  await choices.first().click();
  const details = page.getByRole("complementary", { name: "Detalhes da mídia" });
  await expect(details).toBeVisible();
  const brand = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.backgroundColor = "var(--color-brand)";
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });
  await expect(choices.first().locator("..").locator('[data-slot="checkbox-indicator"]')).toHaveCSS("background-color", brand);
  await choices.last().click();
  await expect(choices.first()).toBeChecked();
  await expect(choices.last()).toBeChecked();
  await expect(choices.nth(2)).not.toBeChecked();
  await expect(details).toBeHidden();

  const selection = page.getByRole("group", { name: "Seleção de mídia" });
  await expect(selection).toHaveCSS("position", "fixed");
  await expect(selection).toBeInViewport({ ratio: 1 });
  const bar = (await selection.boundingBox())!;
  expect(bar.x + bar.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);

  await choices.nth(1).click({ modifiers: ["Shift"] });
  await expect(gallery.getByRole("checkbox", { checked: true })).toHaveCount(5);
  await choices.nth(2).click();
  await expect(gallery.getByRole("checkbox", { checked: true })).toHaveCount(4);
  await selection.getByRole("button", { name: "Limpar seleção" }).click();
  await expect(gallery.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(selection).toBeHidden();

  await choices.first().click();
  await choices.nth(1).click();
  await selection.getByRole("button", { name: "Ações da seleção" }).click();
  await page.getByRole("menuitem", { name: "Excluir imagens" }).click();
  const confirmation = page.getByRole("dialog", { name: "Excluir 2 imagens" });
  await expect(confirmation.getByText("Capa · Teste")).toHaveCount(2);
  await expect(choices).toHaveCount(5);
  const [deletion] = await Promise.all([
    page.waitForRequest(request => request.method() === "POST" && new URL(request.url()).pathname === "/api/v1/admin/media/bulk-delete"),
    confirmation.getByRole("button", { name: "Confirmar exclusão" }).click(),
  ]);
  expect(deletion.postDataJSON()).toEqual({ ids: fullGallery.slice(0, 2).map(item => item.id) });
  await expect(confirmation).toBeHidden();
  await expect(choices).toHaveCount(3);
});

test("capa de jogo reutiliza imagem e permite remover a seleção", async ({ page }) => {
  items = [item];
  await page.goto("/admin/jogos/novo");
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Selecionar imagem", exact: true });
  await expect(dialog).toBeVisible();
  const bounds = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds).not.toBeNull();
  expect(bounds!.width).toBeCloseTo(Math.min(1024, viewport.width - 32), 0);
  expect(bounds!.height).toBeCloseTo(Math.min(704, viewport.height * 0.85), 0);
  expect(bounds!.x).toBeGreaterThanOrEqual(16);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  const image = dialog.getByRole("checkbox", { name: "Selecionar capa.png" });
  const useImage = dialog.getByRole("button", { name: "Usar imagem" });
  await image.click();
  await expect(image).toBeChecked();
  await image.click();
  await expect(image).not.toBeChecked();
  await expect(useImage).toBeHidden();
  await image.click();
  await useImage.click();
  await expect(page.getByRole("button", { name: "Alterar imagem", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remover imagem", exact: true }).click();
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).first().click();
  await page.getByRole("checkbox", { name: "Selecionar capa.png" }).click();
  await page.getByRole("button", { name: "Usar imagem" }).click();
  await page.getByLabel("Nome do jogo", { exact: true }).fill("Teste");
  await page.getByLabel("Endereço do jogo", { exact: true }).fill("teste");
  await page.getByRole("button", { name: "Criar jogo", exact: true }).click();
  await expect(page).toHaveURL(`/admin/jogos/${item.id}`);
  expect(savedGame?.imageUrl).toBe(item.url);
});

for (const deleted of [false, true]) {
  test(deleted ? "permite restaurar um cadastro de jogo excluído" : "abre o cadastro existente do Codenames", async ({ page }) => {
    const existing = { id: item.id, version: 4, deleted };
    await page.route("**/api/v1/admin/games", async route => {
      expect(route.request().method()).toBe("POST");
      expect(route.request().postDataJSON().slug).toBe("codenames");
      await route.fulfill({ status: 409, json: { error: {
        code: "GAME_ALREADY_EXISTS", message: "Já existe um cadastro para este jogo.", details: existing,
      } } });
    });
    const record = { slug: "codenames", name: "Codenames", enabled: !deleted, imageUrl: null };
    if (deleted) {
      await page.route(`**/api/v1/admin/games/${item.id}/restore`, async route => {
        expect(route.request().method()).toBe("POST");
        expect(route.request().postDataJSON()).toEqual({ version: existing.version });
        savedGame = record;
        await route.fulfill({ json: { ...record, id: item.id, version: existing.version + 1 } });
      });
    } else { savedGame = record; }
    await page.goto("/admin/jogos/novo");
    await page.getByLabel("Nome do jogo", { exact: true }).fill("Codenames");
    await page.getByRole("button", { name: "Criar jogo", exact: true }).click();
    if (deleted) {
      await expect(page.getByRole("alert").filter({ hasText: "será restaurado como inativo" })).toBeVisible();
      await page.getByRole("button", { name: "Restaurar cadastro" }).click();
    } else {
      await page.getByRole("link", { name: "Abrir cadastro" }).click();
    }
    await expect(page).toHaveURL(`/admin/jogos/${item.id}`);
    await expect(page.getByLabel("Nome do jogo", { exact: true })).toHaveValue("Codenames");
    if (deleted) await expect(page.getByRole("switch", { name: "Jogo ativo" })).not.toBeChecked();
  });
}

test("mantém os detalhes acessíveis enquanto a grade do seletor rola", async ({ page }, testInfo) => {
  items = fullGallery;
  await page.goto("/admin/jogos/novo");
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Selecionar imagem", exact: true });
  const gallery = dialog.getByRole("region", { name: "Grade de mídia" });
  const details = dialog.getByRole("complementary", { name: "Detalhes da mídia" });
  const useImage = details.getByRole("button", { name: "Usar imagem" });

  await gallery.getByRole("checkbox", { name: "Selecionar capa.png" }).click();
  await expect(useImage).toBeInViewport({ ratio: 1 });
  const galleryBounds = (await gallery.boundingBox())!;
  const detailsBounds = (await details.boundingBox())!;
  if (testInfo.project.name === "desktop") {
    expect(detailsBounds.x).toBeGreaterThan(galleryBounds.x + galleryBounds.width);
    expect(detailsBounds.y).toBeCloseTo(galleryBounds.y, 0);
  } else {
    expect(detailsBounds.y).toBeGreaterThan(galleryBounds.y + galleryBounds.height);
  }

  const lastImage = gallery.getByRole("checkbox", { name: "Selecionar imagem-23.png" });
  await expect(lastImage).not.toBeInViewport();
  await lastImage.scrollIntoViewIfNeeded();
  await expect(lastImage).toBeInViewport();
  await expect.poll(() => gallery.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect((await details.boundingBox())?.y).toBeCloseTo(detailsBounds.y, 0);

  await lastImage.click();
  await expect(details.getByText("imagem-23.png", { exact: true })).toBeInViewport();
  await expect(useImage).toBeInViewport({ ratio: 1 });
  await useImage.click();
  await expect(dialog).toBeHidden();
});

test("biblioteca mantém os detalhes ao alcance durante a rolagem da página", async ({ page }, testInfo) => {
  items = fullGallery;
  await page.goto("/admin/midia");
  const gallery = page.getByRole("region", { name: "Grade de mídia" });
  const details = page.getByRole("complementary", { name: "Detalhes da mídia" });
  await gallery.getByRole("checkbox", { name: "Selecionar capa.png" }).click();
  if (testInfo.project.name === "desktop") {
    const galleryBounds = (await gallery.boundingBox())!;
    const detailsBounds = (await details.boundingBox())!;
    expect(detailsBounds.x).toBeGreaterThan(galleryBounds.x + galleryBounds.width);
  }
  const deleteImage = details.getByRole("button", { name: "Excluir imagem", exact: true });
  await expect(deleteImage).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(deleteImage).toBeInViewport({ ratio: 1 });
});

test("configurações selecionam imagem existente no modal de edição", async ({ page }) => {
  items = [item]; await page.goto("/admin/configuracoes");
  await page.getByRole("button", { name: "Editar imagem de compartilhamento", exact: true }).first().click();
  await page.getByRole("button", { name: "Selecionar imagem", exact: true }).click();
  await page.getByRole("checkbox", { name: "Selecionar capa.png" }).click();
  await page.getByRole("button", { name: "Usar imagem" }).click();
  await page.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(page.getByText("Configurações salvas.", { exact: true })).toBeVisible(); expect(settings.image).toBe(item.url);
});

test("endereço do jogo acompanha nome ao sair e normaliza edição manual sem sobrescrevê-la", async ({ page }) => {
  await page.goto("/admin/jogos/novo");
  const name = page.getByLabel("Nome do jogo", { exact: true });
  const slug = page.getByLabel("Endereço do jogo", { exact: true });
  await name.fill("Jogo de AÇÃO");
  await name.press("Tab");
  await expect(slug).toHaveValue("jogo-de-acao");
  // Focar o endereço gerado sem editá-lo não o torna personalizado.
  await slug.press("Tab");
  await name.fill("Outro Jogo");
  await name.press("Tab");
  await expect(slug).toHaveValue("outro-jogo");
  await slug.fill("  Meu Endereço   Único!  ");
  await slug.press("Tab");
  await expect(slug).toHaveValue("meu-endereco-unico");
  await name.fill("Nome final");
  await name.press("Tab");
  await expect(slug).toHaveValue("meu-endereco-unico");
  await page.getByRole("button", { name: "Criar jogo", exact: true }).click();
  await expect.poll(() => savedGame?.slug).toBe("meu-endereco-unico");
});

test("criar jogo com Enter no nome gera endereço mesmo sem sair do campo", async ({ page }) => {
  await page.goto("/admin/jogos/novo");
  await page.getByLabel("Nome do jogo", { exact: true }).fill("Jogo Rápido");
  await page.getByLabel("Nome do jogo", { exact: true }).press("Enter");
  await expect.poll(() => savedGame?.slug).toBe("jogo-rapido");
});
