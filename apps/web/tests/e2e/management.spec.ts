import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { expect, test } from "@playwright/test";

const adminId = "93089d02-0b34-4b78-9d3e-f2679c190b5b";
const userId = "93089d02-0b34-4b78-9d3e-f2679c190b5c";
const couponId = "93089d02-0b34-4b78-9d3e-f2679c190b5d";
const opId = "93089d02-0b34-4b78-9d3e-f2679c190b5e";
const admin = { id: adminId, username: "Marco", displayName: "Marco", role: "admin" };
const baseUser = { id: userId, username: "Tonho", displayName: "Tonho", role: "user", status: "active", balance: 30, createdAt: "2026-11-19T04:00:00.000Z", avatarUrl: null, deletionScheduledAt: null as string | null };
let user = { ...baseUser };
let balance = 30;
let unavailable = false;
let adminRole = "admin";
let coupon: { id: string; code: string; amount: number; limit: number | null; startsAt: string | null; endsAt: string | null; paused: boolean; version: number; redeemed: number; distributed: number; linkedToEmblem: boolean; status: string } | null = null;
let redemptions: { id: string; username: string | null; displayName: string | null; avatarUrl: string | null; amount: number; createdAt: string }[] = [];
let transactions: { id: string; description: string; amount: number; balance: number; createdAt: string; reference?: string; claimOrder: number | null }[] = [];
let audit: { id: string; actorId: string; actorUsername: string; action: string; reason: string; createdAt: string; details: Record<string, unknown> }[] = [];
let lastBody: Record<string, unknown> = {};
let api: Server;
function respond(method: string, url: string, body: Record<string, unknown> = {}) {
  const path = new URL(url, "http://api").pathname;
  const page = { items: [] as unknown[], hasMore: false };
  if (path === "/api/v1/me") return { user: { ...admin, role: adminRole } };
  if (path === "/api/v1/economy") return { initialBalance: 30, dailyReward: 10, dailyResetTimeZone: 'America/Sao_Paulo', suggestedBets: [1, 5, 10, 50], defaultBet: 5 };
  if (path === "/api/v1/me/wallet") return { balance };
  if (path === "/api/v1/me/transactions") return page;
  if (path === "/api/v1/auth/csrf") return { token: "fixture" };
  if (path === "/api/v1/profiles/Tonho/preview") {
    return { username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl, joinedAt: "2026-11-19", matches: 3, wins: 1, achievements: 0 };
  }
  if (path === "/api/v1/rewards/daily" || path === "/api/v1/coupons/redeem") {
    if (method === "POST") { balance += coupon?.amount ?? 0; lastBody = body; }
    return { balance, eligible: true, lastClaimAt: null, nextClaimAt: null, serverNow: new Date().toISOString() };
  }
  if (path === "/api/v1/admin/users") {
    const query = new URL(url, "http://api").searchParams;
    const q = (query.get("q") ?? "").toLowerCase(); const status = query.get("status") ?? "all";
    const items = user.username.toLowerCase().includes(q) && (status === "all" || status === user.status) ? [user] : [];
    return { items, total: items.length, hasMore: false, counts: { all: user.username.toLowerCase().includes(q) ? 1 : 0, active: user.username.toLowerCase().includes(q) && user.status === "active" ? 1 : 0, suspended: user.username.toLowerCase().includes(q) && user.status === "suspended" ? 1 : 0 } };
  }
  if (path === `/api/v1/admin/users/${userId}/password` && method === "PATCH") {
    lastBody = body;
    audit.unshift({ id: randomUUID(), actorId: adminId, actorUsername: "Marco", action: "user.password", reason: "", details: {}, createdAt: new Date().toISOString() });
    return { ok: true };
  }
  if (path === `/api/v1/admin/users/${userId}/identity` && method === "PATCH") {
    lastBody=body;user={...user,displayName:String(body.displayName),username:String(body.username)};
    audit.unshift({id:randomUUID(),actorId:adminId,actorUsername:"Marco",action:"user.identity",reason:"",details:{},createdAt:new Date().toISOString()});
    return {ok:true};
  }
  if (path === `/api/v1/admin/users/${userId}` && method === "DELETE") {
    user = { ...user, status: "suspended", deletionScheduledAt: new Date(Date.now() + 30 * 86400000).toISOString() };
    return { ok: true };
  }
  if (path === `/api/v1/admin/users/${userId}` && method === "PATCH") {
    lastBody = body; user = { ...user, role: String(body.role), status: String(body.status), deletionScheduledAt: body.status === "active" ? null : user.deletionScheduledAt };
    audit.unshift({ id: opId, actorId: adminId, actorUsername: "Marco", action: "user.permissions", reason: String(body.reason), details: {}, createdAt: new Date().toISOString() });
    return { ok: true };
  }
  if (path === `/api/v1/admin/users/${userId}/adjustments`) {
    lastBody = body; const amount = Number(body.amount) * (body.direction === "add" ? 1 : -1); user.balance += amount;
    transactions.unshift({ id: opId, description: "Ajuste administrativo · Crédito", amount, balance: user.balance, createdAt: new Date().toISOString(), reference: String(body.reason), claimOrder: null });
    return { ok: true };
  }
  if (path === `/api/v1/admin/users/${userId}`) return { user, transactions: { items: transactions, hasMore: false }, audit: { items: audit, hasMore: false } };
  if (path === "/api/v1/admin/coupons" && method === "POST" || path === `/api/v1/admin/coupons/${couponId}` && method === "PATCH") {
    lastBody = body;
    coupon = { id: couponId, code: String(body.code), amount: Number(body.amount), limit: body.limit === null ? null : Number(body.limit), startsAt: body.startsAt as string | null,
      endsAt: body.endsAt as string | null, paused: Boolean(body.paused), version: (coupon?.version ?? -1) + 1, redeemed: 0, distributed: 0, linkedToEmblem: false, status: body.paused ? "Pausado" : "Ativo" };
    return { id: couponId };
  }
  if (coupon && path === `/api/v1/admin/coupons/${couponId}/archive` && method === "POST") {
    lastBody = body;
    coupon = { ...coupon, status: "Arquivado", version: coupon.version + 1 };
    return { ok: true };
  }
  if (path === `/api/v1/admin/coupons/${couponId}` && method === "DELETE") {
    lastBody = body;
    coupon = null;
    return { ok: true };
  }
  if (path === "/api/v1/admin/coupons") {
    const status = new URL(url, "http://api").searchParams.get("status") ?? "Todos";
    const items = coupon && (status === coupon.status || status === "Todos" && coupon.status !== "Arquivado") ? [coupon] : [];
    return { items, total: items.length, hasMore: false, counts: { Todos: coupon && coupon.status !== "Arquivado" ? 1 : 0, Ativo: coupon?.status === "Ativo" ? 1 : 0, Agendado: 0, Pausado: coupon?.status === "Pausado" ? 1 : 0, Expirado: 0, Esgotado: 0, Arquivado: coupon?.status === "Arquivado" ? 1 : 0 } };
  }
  if (path === `/api/v1/admin/coupons/${couponId}`) return { coupon, redemptions: { items: redemptions, hasMore: false }, audit: page };
  if (path === `/api/v1/admin/coupons/${couponId}/redemptions`) {
    const q = new URL(url, "http://api").searchParams.get("q") ?? "";
    return { items: redemptions.filter(item => !q || item.username?.includes(q)), hasMore: false };
  }
  return page;
}
test.beforeAll(async () => {
  api = createServer((request, response) => {
    response.setHeader("content-type", "application/json");
    if (adminRole !== "admin" && request.url?.startsWith("/api/v1/admin")) { response.statusCode = 404; response.end("{}"); return; }
    if (unavailable && request.url?.startsWith("/api/v1/admin")) { response.statusCode = 503; response.end("{}"); return; }
    response.end(JSON.stringify(respond(request.method ?? "GET", request.url ?? "/")));
  });
  await new Promise<void>((resolve, reject) => { api.once("error", reject); api.listen(3201, "127.0.0.1", resolve); });
});
test.afterAll(async () => {
  if (!api?.listening) return;
  api.closeAllConnections();
  await new Promise<void>((resolve, reject) => api.close(error => error ? reject(error) : resolve()));
});
test.beforeEach(async ({ context, page }) => {
  user = { ...baseUser }; balance = 30; coupon = null; redemptions = []; transactions = []; audit = []; lastBody = {}; unavailable = false; adminRole = "admin";
  await context.addCookies([{ name: "croebet-session", value: "management-test", url: "http://127.0.0.1:3100" }]);
  await page.route("**/api/v1/**", route => {
    const request = route.request();
    if (adminRole !== "admin" && request.url().includes("/api/v1/admin")) return route.fulfill({ status: 404, json: {} });
    return route.fulfill({ json: respond(request.method(), request.url(), request.postDataJSON() ?? {}) });
  });
});
test("lista de usuários reais já está no HTML sem JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies([{ name: "croebet-session", value: "management-test", url: "http://127.0.0.1:3100" }]);
  const page = await context.newPage(); await page.goto("/admin/usuarios");
  await expect(page.getByRole("link", { name: "Ver usuário Tonho" })).toBeVisible();
  await expect(page.getByText("Carregando painel…")).toHaveCount(0);
  await context.close();
});
test("identidade na lista abre a ficha administrativa e a prévia aponta para o perfil público", async ({ page, isMobile }) => {
  await page.goto("/admin/usuarios");
  const identity = page.getByRole("link", { name: "Tonho @Tonho", exact: true });
  await expect(identity).toHaveAttribute("href", `/admin/usuarios/${userId}`);
  if (!isMobile) {
    await identity.getByText("Tonho", { exact: true }).hover();
    const preview = page.locator('[data-slot="hover-card-content"]');
    await expect(preview.getByText("Partidas válidas")).toBeVisible();
    await expect(preview.getByRole("link", { name: "Ver perfil", exact: true })).toHaveAttribute("href", "/perfil/Tonho");
  }
  await identity.getByText("Tonho", { exact: true }).click();
  await expect(page).toHaveURL(`/admin/usuarios/${userId}`);
  await expect(page.getByRole("heading", { name: "Tonho", exact: true })).toBeVisible();
});
test("identidade de usuário suspenso abre a ficha administrativa", async ({ page }) => {
  user.status = "suspended";
  await page.goto("/admin/usuarios");
  const identity = page.getByRole("link", { name: "Tonho @Tonho", exact: true });
  await expect(identity).toHaveAttribute("href", `/admin/usuarios/${userId}`);
  await identity.click();
  await expect(page).toHaveURL(`/admin/usuarios/${userId}`);
});
test("alteração de permissão envia motivo e estado esperado ao backend", async ({ page }) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await page.getByRole("button", { name: "Editar permissão", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: /^Permissão/ }).selectOption("admin");
  await dialog.getByLabel("Motivo").fill("Equipe de moderação");
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Equipe de moderação", { exact: true })).toBeVisible();
  expect(lastBody.expectedRole).toBe("user"); expect(lastBody.role).toBe("admin");
});
test("ajuste sem motivo atualiza saldo e movimentações", async ({ page }) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await page.getByRole("button", { name: "Editar saldo em croins" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Valor em Croins").fill("7");
  await dialog.getByRole("button", { name: "Adicionar Croins", exact: true }).click();
  await expect(page.getByText("Ajuste administrativo · Crédito")).toBeVisible();
  await expect(page.getByText("Saldo: 37", { exact: true })).toBeVisible();
  expect(lastBody.direction).toBe("add"); expect(lastBody.amount).toBe(7); expect(lastBody.reason).toBe(""); expect(lastBody.requestId).toEqual(expect.any(String));
});
test("ajuste usa sinal do valor e mostra saldo atual no modal", async ({ page }) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await page.getByRole("button", { name: "Editar saldo em croins" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Saldo atual em Croins")).toContainText("30");
  await expect(dialog.getByRole("group", { name: "Tipo de ajuste" })).toHaveCount(0);
  const value = dialog.getByLabel("Valor em Croins");
  await expect(dialog.getByRole("button", { name: "Adicionar Croins", exact: true })).toBeDisabled();
  await value.fill("-7");
  await expect(dialog.getByRole("button", { name: "Retirar Croins", exact: true })).toBeEnabled();
  await value.fill("7");
  await expect(dialog.getByRole("button", { name: "Adicionar Croins", exact: true })).toBeEnabled();
  await value.fill("0");
  await expect(dialog.getByRole("button", { name: "Adicionar Croins", exact: true })).toBeDisabled();
  await value.fill("-7");
  await dialog.getByRole("button", { name: "Retirar Croins", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Saldo: 23", { exact: true })).toBeVisible();
  expect(lastBody.direction).toBe("remove"); expect(lastBody.amount).toBe(7);
  await page.getByRole("button", { name: "Editar saldo em croins" }).click();
  await expect(dialog.getByLabel("Saldo atual em Croins")).toContainText("23");
  await expect(value).toBeEmpty();
  await expect(dialog.getByRole("button", { name: "Adicionar Croins", exact: true })).toBeDisabled();
});
for (const { code, amount, expectedBalance } of [
  { code: "LIVE7", amount: 7, expectedBalance: 37 },
  { code: "DEBIT50", amount: -50, expectedBalance: -20 },
]) test(`cupom ${code} é criado com valor livre, datas UTC e resgatado pela carteira`, async ({ page, isMobile }) => {
  await page.goto("/admin/cupons/novo");
  await expect(page.getByLabel("Croins por resgate")).toHaveValue("");
  await page.getByLabel("Código do cupom").fill(code);
  await page.getByLabel("Croins por resgate").fill(String(amount));
  await page.getByLabel("Início (Brasília, UTC−03)", { exact: true }).fill("2026-01-01T12:00");
  await page.getByLabel("Motivo").fill("Cupom da live");
  await page.getByRole("button", { name: "Salvar cupom", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/cupons/${couponId}$`));
  expect(lastBody.amount).toBe(amount);
  expect(lastBody.startsAt).toBe("2026-01-01T15:00:00.000Z"); expect(lastBody.limit).toBeNull();
  if (isMobile) {
    await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
    await page.getByRole("dialog", { name: "Menu da Croebet" }).getByRole("link", { name: "Ver carteira" }).click();
    await page.getByRole("main").getByRole("button", { name: "Resgatar cupom" }).click();
  } else await page.locator("header").getByRole("button", { name: "Resgatar cupom" }).click();
  const dialog = page.getByRole("dialog"); await dialog.getByLabel("Código do cupom").fill(code.toLowerCase());
  await dialog.getByRole("button", { name: "Resgatar cupom", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("header [aria-live=polite]").first()).toContainText(`Saldo de ${expectedBalance} Croins`);
  expect(lastBody.code).toBe(code);
});
test("falha inicial da API não é apresentada como lista vazia", async ({ page }) => {
  unavailable = true; await page.goto("/admin/usuarios");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Não foi possível carregar estes dados.");
  await expect(page.getByText("Nenhum usuário encontrado.")).toHaveCount(0);
  unavailable = false; await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByRole("link", { name: "Ver usuário Tonho" })).toBeVisible();
});

test("busca e filtro consultam as contas reais sem carteiras de demonstração", async ({ page }) => {
  await page.goto("/admin/usuarios");
  const search = page.getByRole("searchbox", { name: "Buscar usuários no admin" });
  await search.fill("inexistente"); await search.press("Enter");
  await expect(page.getByText("Nenhum usuário encontrado.")).toBeVisible();
  await page.getByRole("searchbox", { name: "Buscar usuários no admin" }).fill("Tonho");
  await search.press("Enter");
  await expect(page.getByRole("link", { name: "Ver usuário Tonho" })).toBeVisible();
  await page.getByRole("link", { name: "Suspensos", exact: true }).click();
  await expect(page.getByText("Nenhum usuário encontrado.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("croebet:demo-wallet:tonho"))).toBeNull();
});
test("conta comum recebe 404 nas páginas administrativas", async ({ page }) => {
  adminRole = "user";
  for (const path of ["/admin/usuarios", `/admin/usuarios/${userId}`, "/admin/cupons/novo"]) {
    await page.goto(path); await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar saldo em croins" })).toHaveCount(0);
  }
});
test("pausa do cupom envia versão e motivo e permanece após reload", async ({ page }) => {
  coupon = { id: couponId, code: "PAUSA7", amount: 7, limit: null, startsAt: null, endsAt: null, paused: false, version: 0, redeemed: 0, distributed: 0, linkedToEmblem: false, status: "Ativo" };
  await page.goto(`/admin/cupons/${couponId}`);
  await page.getByLabel("Cupom pausado").check(); await page.getByLabel("Motivo").fill("Pausa da live");
  await page.getByRole("button", { name: "Salvar cupom", exact: true }).click();
  await expect(page.getByText("Pausado", { exact: true })).toBeVisible();
  expect(lastBody.version).toBe(0); expect(lastBody.paused).toBe(true);
  await page.reload(); await expect(page.getByLabel("Cupom pausado")).toBeChecked();
});

test("linhas editáveis alteram nome e usuário pelo admin", async ({page}) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await page.getByRole("button",{name:"Editar nome",exact:true}).click();
  let dialog=page.getByRole("dialog");
  await dialog.getByLabel("Nome",{exact:true}).fill("Tonho da comunidade");
  await dialog.getByRole("button",{name:"Salvar alterações"}).click();
  await expect(page.getByRole("heading",{name:"Tonho da comunidade",exact:true})).toBeVisible();
  expect(lastBody.expectedDisplayName).toBe("Tonho");expect(lastBody.username).toBe("Tonho");
  await page.getByRole("button",{name:"Editar nome de usuário",exact:true}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByLabel("Nome de usuário",{exact:true}).fill("Tonho_Novo");
  await dialog.getByRole("button",{name:"Salvar alterações"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(lastBody.expectedUsername).toBe("Tonho");expect(lastBody.displayName).toBe("Tonho da comunidade");
  await page.reload();
  await expect(page.getByText("@Tonho_Novo",{exact:true}).first()).toBeVisible();
  await page.getByRole("button",{name:"Editar status",exact:true}).click();
  dialog=page.getByRole("dialog");
  await dialog.getByLabel("Status",{exact:true}).selectOption("suspended");
  await dialog.getByRole("button",{name:"Salvar alterações"}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(lastBody.role).toBe("user");expect(lastBody.status).toBe("suspended");
});

test("admin identifica o primeiro resgate e o segundo do horário bugado", async ({ page }) => {
  transactions = [
    { id: opId, description: "Resgate diário", amount: 10, balance: 40, createdAt: new Date().toISOString(), reference: "Resgate diário", claimOrder: 1 },
    { id: randomUUID(), description: "Resgate diário", amount: 10, balance: 50, createdAt: new Date().toISOString(), reference: "Resgate diário", claimOrder: 2 },
  ];
  await page.goto(`/admin/usuarios/${userId}`);
  await expect(page.getByText("Resgate diário", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1º resgate", { exact: true })).toBeVisible();
  await expect(page.getByText("2º resgate · horário bugado", { exact: true })).toBeVisible();
});
test("cadastro é fixo; exclusão exige confirmação e reativação cancela o prazo", async ({ page }) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await expect(page.getByRole("button", { name: "Editar cadastro" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar saldo em croins" })).toBeVisible();
  await page.getByRole("button", { name: "Excluir conta", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(user.status).toBe("active");
  await page.getByRole("button", { name: "Excluir conta", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Excluir conta", exact: true }).click();
  await expect(page.getByText("Exclusão agendada", { exact: true })).toBeVisible();
  await expect(page.getByText(/Exclusão permanente em/)).toBeVisible();
  await page.getByRole("button", { name: "Editar status", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Status", { exact: true }).selectOption("active");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByRole("button", { name: "Excluir conta", exact: true })).toBeVisible();
  expect(user.deletionScheduledAt).toBeNull();
});

test("admin altera senha com confirmação, validação e auditoria", async ({ page }) => {
  await page.goto(`/admin/usuarios/${userId}`);
  await page.getByRole("button", { name: "Editar senha", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const password = "nova senha de teste";
  await dialog.getByLabel("Nova senha", { exact: true }).fill("curta");
  await dialog.getByLabel("Confirmar nova senha").fill("curta");
  await dialog.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByText("Use uma senha de 8 a 128 caracteres.", { exact: true })).toBeVisible();
  expect(lastBody).toEqual({});
  await dialog.getByLabel("Nova senha", { exact: true }).fill(password);
  await dialog.getByRole("button", { name: "Salvar senha" }).click();
  await expect(page.getByText("As senhas não coincidem.", { exact: true })).toBeVisible();
  expect(lastBody).toEqual({});
  await dialog.getByLabel("Confirmar nova senha").fill(password);
  await dialog.getByRole("button", { name: "Salvar senha" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByText("Senha alterada", { exact: true })).toBeVisible();
  expect(lastBody).toEqual({ newPassword: password });
  await page.getByRole("button", { name: "Editar senha", exact: true }).click();
  await expect(dialog.getByLabel("Nova senha", { exact: true })).toHaveValue("");
});


test("admin exclui cupom sem uso e arquiva cupom resgatado", async ({ page }) => {
  respond("POST", "/api/v1/admin/coupons", { code: "ENGANO", amount: 7, limit: null });
  await page.goto(`/admin/cupons/${couponId}`);
  await page.getByRole("button", { name: "Excluir cupom" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(page).toHaveURL("/admin/cupons");
  await expect(page.getByText("Nenhum cupom encontrado.")).toBeVisible();
  expect(lastBody).toEqual({ version: 0 });

  respond("POST", "/api/v1/admin/coupons", { code: "RESGATADO", amount: 7, limit: null });
  if (coupon) { coupon.redeemed = 1; coupon.distributed = 7; }
  await page.goto(`/admin/cupons/${couponId}`);
  await expect(page.getByRole("button", { name: "Excluir cupom" })).toHaveCount(0);
  await page.getByRole("button", { name: "Arquivar cupom" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmar arquivamento" }).click();
  await expect(page).toHaveURL("/admin/cupons");
  await expect(page.getByText("Nenhum cupom encontrado.")).toBeVisible();
  await page.getByRole("link", { name: "Arquivados" }).click();
  await page.getByRole("link", { name: "Gerenciar RESGATADO" }).click();
  await expect(page.getByText("Arquivado", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Histórico de resgates" })).toBeVisible();
  await expect(page.getByLabel("Código do cupom")).toBeDisabled();
});

test("histórico de resgates mostra foto, nome e usuário", async ({ page }) => {
  respond("POST", "/api/v1/admin/coupons", { code: "RESGATADO", amount: 7, limit: null, startsAt: null, endsAt: null });
  const avatarUrl = `/api/v1/avatars/${userId}.webp`;
  const createdAt = new Date().toISOString();
  redemptions = [
    { id: opId, username: "Tonho", displayName: "Tonho da comunidade", avatarUrl, amount: 7, createdAt },
    { id: randomUUID(), username: null, displayName: null, avatarUrl: null, amount: 7, createdAt },
  ];
  await page.route(`**${avatarUrl}`, route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="blue"/></svg>',
  }));
  await page.goto(`/admin/cupons/${couponId}`);
  const identity = page.getByRole("link", { name: "Tonho da comunidade @Tonho", exact: true });
  await expect(identity).toHaveAttribute("href", "/perfil/Tonho");
  await expect(identity.locator("img")).toHaveAttribute("src", avatarUrl);
  await expect(page.getByRole("cell", { name: "Conta removida", exact: true })).toBeVisible();

  await page.getByRole("searchbox", { name: "Buscar usuário nos resgates" }).fill("Tonho");
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Conta removida", exact: true })).toHaveCount(0);
  await expect(identity).toBeVisible();
});
