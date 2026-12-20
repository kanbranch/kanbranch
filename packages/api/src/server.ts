import { serve } from "@hono/node-server";
import { createDatabase, migrateDatabase } from "@kanbranch/db";
import { API_PREFIX, createApp } from "./app";
import { BoardEvents, feedFromDatabase } from "./board-events";
import { loadConfig } from "./config";
import { logMailer, smtpMailer } from "./mail";

const config = loadConfig(process.env);
if (config.migrationsDir !== undefined) {
  console.log(`Applying database migrations from ${config.migrationsDir}.`);
  await migrateDatabase(config.databaseUrl, config.migrationsDir);
}
if (config.smtp === undefined) {
  console.log("SMTP_URL is not set: account emails, such as password reset links, go to this log.");
}
const connection = createDatabase(config.databaseUrl);
const events = new BoardEvents();
void feedFromDatabase(connection, events);
const shutdown = new AbortController();
const app = createApp({
  db: connection.db,
  auth: config.auth,
  events,
  webRoot: config.webRoot,
  sourceUrl: config.sourceUrl,
  mailer: config.smtp === undefined ? logMailer : smtpMailer(config.smtp),
  logRequests: true,
  signal: shutdown.signal,
  proxyHops: config.proxyHops,
});

const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) => {
  const origin = `http://${info.address}:${info.port}`;
  console.log(`KanBranch API listening on ${origin} (spec: ${origin}${API_PREFIX}/openapi.json)`);
});

function shutDown(signal: NodeJS.Signals): void {
  console.log(`${signal} received, shutting down.`);
  // Event and MCP streams would otherwise hold the server open.
  events.close();
  shutdown.abort();
  server.close((serverError) => {
    if (serverError !== undefined) {
      console.error("HTTP server did not close cleanly:", serverError);
    }
    connection.close().then(
      () => process.exit(serverError === undefined ? 0 : 1),
      (databaseError: unknown) => {
        console.error("Database pool did not close cleanly:", databaseError);
        process.exit(1);
      },
    );
  });
}

process.once("SIGINT", shutDown);
process.once("SIGTERM", shutDown);
