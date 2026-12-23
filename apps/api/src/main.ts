import { expireCancellations } from "./modules/matches/cancellation.ts";
import { advanceDeferredMatches } from "./modules/matches/service.ts";
import { createImageStorage } from "./modules/storage/images.ts";
import { cleanupMedia } from "./modules/media/service.ts";
import { cleanupDeletedAccounts } from "./modules/auth/account-cleanup.ts";
import { cleanupAuthState } from "./modules/auth/cleanup.ts";
import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";
import { createDatabase } from "./db/client.ts";
import { authRoutes } from "./modules/auth/routes.ts";
import { createAvatarStorage } from "./modules/avatars/storage.ts";
import { cleanupAvatars } from "./modules/avatars/cleanup.ts";
import type { Socket } from "node:net";
const config = readConfig();
const { pool } = createDatabase(config.DATABASE_URL);
pool.on("error", () => console.error("Falha na conexão ociosa com PostgreSQL."));
const app = createApp(async () => {
  const result = await pool.query("select environment from application_environment where id = 1");
  if (result.rows[0]?.environment !== config.APP_ENV) throw new Error("Ambiente do banco incompatível.");
}, true, config.DEPLOYMENT_STATUS_FILE);
const avatarStorage = createAvatarStorage(config);
const mediaStorage = createImageStorage(config, "media");
await app.register(authRoutes, { pool, config, avatarStorage, mediaStorage });
let cleanupTask: Promise<void> | undefined;
function cleanup() {
  cleanupTask ??= cleanupDeletedAccounts(pool, config.APP_ENV)
    .then(() => cleanupAvatars(pool, avatarStorage, config.APP_ENV))
    .then(() => cleanupMedia(pool, mediaStorage, config.APP_ENV))
    .then(async () => { await cleanupAuthState(pool, config.APP_ENV); })
    .catch(() => { app.log.warn("Não foi possível concluir as exclusões pendentes; nova tentativa em um minuto."); })
    .finally(() => { cleanupTask = undefined; });
  return cleanupTask;
}
let cancellationTask: Promise<void> | undefined;
function settleExpiredVotes() {
  cancellationTask ??= expireCancellations(pool)
    .catch(error => app.log.error(error, "Falha ao apurar propostas de abandono."))
    .finally(() => { cancellationTask = undefined; });
}
const cancellationTimer = setInterval(settleExpiredVotes, 1000);
cancellationTimer.unref();
settleExpiredVotes();
let automationTask:Promise<void>|undefined;
const automationTimer=setInterval(()=>{
 automationTask ??= advanceDeferredMatches(pool).catch(()=>{app.log.warn("Não foi possível avançar as automações de partidas; uma nova tentativa será feita.");}).finally(()=>{automationTask=undefined;});
},250);
automationTimer.unref();
const cleanupTimer = setInterval(() => { void cleanup(); }, 60000);
cleanupTimer.unref();
void cleanup();
const unparsed = new Set<Socket>();
const httpRequests = new Map<string, { method: string; route: string; started: number }>();
let closing = false;
let stage = "fastify.close";
app.server.on("connection", socket => {
  if (closing) { socket.destroy(); return; }
  unparsed.add(socket);
  socket.once("close", () => unparsed.delete(socket));
});
app.server.prependListener("request", request => unparsed.delete(request.socket));
app.server.prependListener("upgrade", (_request, socket) => unparsed.delete(socket as Socket));
app.addHook("onRequest", async (request, reply) => {
  httpRequests.set(request.id, { method: request.method, route: request.routeOptions.url ?? "unmatched", started: Date.now() });
  const finished = () => { httpRequests.delete(request.id); };
  reply.raw.once("finish", finished);
  reply.raw.once("close", finished);
});
app.addHook("onClose", async () => {
  stage = "background-tasks";
  await Promise.all([cancellationTask, automationTask, cleanupTask]);
  stage = "postgres-pool";
  await pool.end();
});
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  clearInterval(cleanupTimer);
  clearInterval(automationTimer);
  clearInterval(cancellationTimer);
  function logDrain() {
    const resources: Record<string, number> = {};
    for (const resource of process.getActiveResourcesInfo()) resources[resource] = (resources[resource] ?? 0) + 1;
    app.log.info({
      signal, stage, unparsedConnections: unparsed.size,
      httpCount: httpRequests.size,
      http: [...httpRequests].slice(0, 20).map(([id, { started, ...request }]) => ({id, ...request, elapsedMs: Date.now()-started})),
      tasks: { cleanup: !!cleanupTask, cancellation: !!cancellationTask, automation: !!automationTask },
      pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
      resources,
    }, "Drenagem API");
  }
  logDrain();
  for (const socket of unparsed) socket.destroy();
  const progress = setInterval(logDrain, 5000).unref();
  process.once("exit", () => clearInterval(progress));
  void app.close().then(() => { stage = "waiting-for-process-exit"; logDrain(); }).catch(() => {
    app.log.error({ stage }, "Falha ao encerrar a API");
    process.exitCode = 1;
  });
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => shutdown(signal));
try { await app.listen({ host: config.API_HOST, port: config.API_PORT }); }
catch { console.error("Não foi possível iniciar a API."); shutdown("listen-error"); process.exitCode = 1; }

