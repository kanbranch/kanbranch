import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs from this package's folder and resolves every path below from there.
// It loads this file as CommonJS, so import.meta.dirname is not available.
const rootEnvFile = resolve("../../.env");
if (existsSync(rootEnvFile)) {
  process.loadEnvFile(rootEnvFile);
}

const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./migrations",
  strict: true,
  // `generate` works offline; commands that connect fail with drizzle-kit's own message.
  ...(databaseUrl === undefined ? {} : { dbCredentials: { url: databaseUrl } }),
});
