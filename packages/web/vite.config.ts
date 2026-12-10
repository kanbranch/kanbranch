import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { thirdPartyNotices } from "./third-party-notices.ts";

/** Where `pnpm dev:api` listens. The dev server forwards `/api` there, so no CORS is needed. */
const DEV_API_ORIGIN = "http://127.0.0.1:3000";

export default defineConfig({
  plugins: [react(), tailwindcss(), thirdPartyNotices()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: { "/api": DEV_API_ORIGIN },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
  },
});
