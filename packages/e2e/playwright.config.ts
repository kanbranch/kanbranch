import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const rootEnvFile = resolve(REPO_ROOT, ".env");
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

/** Where `pnpm dev:web` serves the app, forwarding `/api` to `pnpm dev:api`. */
const WEB_URL = "http://127.0.0.1:5173";
const API_URL = `http://127.0.0.1:${process.env.PORT ?? "3000"}`;

export default defineConfig({
  testDir: "src",
  testMatch: "**/*.e2e.ts",
  fullyParallel: true,
  forbidOnly: process.env.CI !== undefined,
  retries: process.env.CI === undefined ? 0 : 1,
  reporter: process.env.CI === undefined ? "list" : "github",
  use: { baseURL: WEB_URL, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // The development servers, started unless they run already, against the database in `.env`.
  webServer: [
    {
      command: "pnpm dev:api",
      cwd: REPO_ROOT,
      url: `${API_URL}/health`,
      reuseExistingServer: true,
    },
    { command: "pnpm dev:web", cwd: REPO_ROOT, url: WEB_URL, reuseExistingServer: true },
  ],
});
