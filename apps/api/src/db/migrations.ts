import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type { Client } from "pg";

export async function lockMigrations(client: Client) {
  await client.query("select pg_advisory_lock(47851233)");
}

export async function applyMigrations(client: Client) {
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
}
