import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: ["session-hydration.spec.ts", "wallet-history.spec.ts", "economy.spec.ts", "management.spec.ts", "admin-overview.spec.ts"],
  outputDir: "test-results/session",
  webServer: {
    gracefulShutdown: { signal: "SIGTERM", timeout: 20000 },
    command: "exec node scripts/e2e-server.mjs dev",
    url: "http://127.0.0.1:3100",
    timeout: 120000,
    env: { API_INTERNAL_URL: "http://127.0.0.1:3201", NEXT_DIST_DIR: ".next-e2e-session" },
    reuseExistingServer: false,
  },
});
