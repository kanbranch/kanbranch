import "../zod-config";
import { createApiReference } from "@scalar/api-reference";
import "@scalar/api-reference/style.css";

// The API's reference, from the document it serves, on a page of its own: Scalar's styles
// would reach into the app's pages. "Test request" calls the API with the page's session, or
// with an agent's token given under its authentication.
createApiReference("#api-docs", {
  url: "/api/v1/openapi.json",
  metaData: { title: "KanBranch API" },
  // The app's theme, chosen in its settings, which theme.js put on the page.
  forceDarkModeState: document.documentElement.classList.contains("dark") ? "dark" : "light",
  hideDarkModeToggle: true,
  // Nothing from elsewhere, which the server's Content-Security-Policy refuses anyway: no fonts,
  // telemetry or Scalar's own services (its AI agent and MCP).
  withDefaultFonts: false,
  telemetry: false,
  agent: { disabled: true },
  mcp: { disabled: true },
  showDeveloperTools: "never",
});
