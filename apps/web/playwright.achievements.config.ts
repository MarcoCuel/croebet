import { defineConfig } from "@playwright/test";
import base from "./playwright.pages.config";
export default defineConfig({
  ...base,
  testMatch: ["achievements.spec.ts", "achievements-access.spec.ts"],
  outputDir: "test-results/achievements",
  webServer: {
    gracefulShutdown: { signal: "SIGTERM", timeout: 20000 },
    command: "exec node scripts/e2e-server.mjs start",
    url: "http://127.0.0.1:3100", timeout: 180000, reuseExistingServer: false,
    env: { API_INTERNAL_URL: "http://127.0.0.1:3201", NEXT_DIST_DIR: ".next-e2e-achievements" },
  },
});
