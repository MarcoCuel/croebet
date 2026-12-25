import { expect, test } from "@playwright/test";
import { startPublicApi } from "../public-api-fixture";

const user = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5b", username: "Piloto", displayName: "Piloto", role: "user" };
const round = { id: "93089d02-0b34-4b78-9d3e-f2679c190b5c", stake: 5, autoTarget: null };
const flying = { ...round, status: "flying", elapsedMs: 0 };
const cashed = { ...round, status: "cashed", cashout: 200, crash: 300, payout: 10 };
let closeApi: (() => Promise<void>) | undefined;

test.beforeAll(async () => {
  let settled = false;
  closeApi = await startPublicApi(request => request.headers.cookie?.includes("croebet-session=aviador-test") ? user : null, async (request, response) => {
    response.setHeader("content-type", "application/json");
    switch (request.url) {
      case "/api/v1/aviador":
        response.end(JSON.stringify({ active: null, history: [] }));
        break;
      case "/api/v1/me/wallet":
        response.end(JSON.stringify({ balance: settled ? 35 : 30 }));
        break;
      case "/api/v1/auth/csrf":
        response.end(JSON.stringify({ token: "aviador-csrf" }));
        break;
      case "/api/v1/aviador/rounds":
        request.resume();
        response.end(JSON.stringify(flying));
        break;
      case `/api/v1/aviador/rounds/${round.id}`:
        await new Promise(resolve => setTimeout(resolve, 1000));
        response.end(JSON.stringify(settled ? cashed : flying));
        break;
      case `/api/v1/aviador/rounds/${round.id}/cashout`: {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk);
        if (request.method !== "POST" || request.headers["content-type"] !== "application/json" || Buffer.concat(chunks).toString() !== "{}") {
          response.statusCode = 415;
          response.end(JSON.stringify({ error: { code: "INVALID_REQUEST", message: "Requisição inválida." } }));
          break;
        }
        if (request.headers["x-csrf-token"] !== "aviador-csrf") {
          response.writeHead(403).end("{}");
          break;
        }
        settled = true;
        response.end(JSON.stringify(cashed));
        break;
      }
      default: return false;
    }
    return true;
  });
});

test.afterAll(async () => { await closeApi?.(); });

test("saque manual do Aviador envia JSON pelo proxy e confirma o prêmio", async ({ context, page }) => {
  await context.addCookies([{ name: "croebet-session", value: "aviador-test", url: "http://127.0.0.1:3100" }]);
  await page.goto("/jogos/aviador");
  await page.getByRole("button", { name: "Apostar 5", exact: true }).click();
  const cashout = page.waitForResponse(response => response.url().endsWith(`/aviador/rounds/${round.id}/cashout`));
  await page.getByRole("button", { name: "Sacar agora" }).click();
  expect((await cashout).status()).toBe(200);
  await expect(page.getByText("Você sacou 10 Croins em 2,00x.")).toBeAttached();
});
