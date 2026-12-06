import { createDatabase } from "@kanbranch/db";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createDemoBoard } from "./demo-board";
import { inProcessClient } from "./in-process-client";

const config = loadConfig(process.env);
const connection = createDatabase(config.databaseUrl);
try {
  const { boardId } = await createDemoBoard(inProcessClient(createApp({ db: connection.db })));
  console.log(`Created demo board ${boardId}. Start pnpm dev:api and pnpm dev:web to see it.`);
} finally {
  await connection.close();
}
