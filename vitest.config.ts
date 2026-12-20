import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const rootEnvFile = resolve(import.meta.dirname, ".env");
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

export default defineConfig({
  test: {
    // End-to-end tests run in a real browser, through Playwright.
    projects: ["packages/*", "!packages/e2e"],
  },
});
