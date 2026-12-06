import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { connectApi } from "./api";
import { ConfigError, loadConfig } from "./config";
import { createKanbranchServer } from "./server";

// MCP clients start this process and talk to it over stdin and stdout, so anything else it
// says goes to stderr.

function configOrExit() {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`KanBranch MCP server: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}

const api = connectApi(configOrExit());
serveStdio(() => createKanbranchServer(api), {
  onerror: (error) => console.error("KanBranch MCP server:", error),
});
