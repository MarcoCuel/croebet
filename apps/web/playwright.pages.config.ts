import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Production build avoids sharing Next dev's lock with the user's running app.
export default defineConfig({
  ...base, testIgnore: [], testMatch: ["pages.spec.ts", "menus.spec.ts", "media.spec.ts", "rankings.spec.ts", "profile.spec.ts"],
  outputDir: "test-results/pages",
  webServer: {
    gracefulShutdown: { signal: "SIGTERM", timeout: 20000 },
    command: "exec node scripts/e2e-server.mjs start",
    url: "http://127.0.0.1:3100", timeout: 180000, reuseExistingServer: false,
    env: { API_INTERNAL_URL: "http://127.0.0.1:3201", NEXT_DIST_DIR: ".next-e2e-pages" },
  },
});
