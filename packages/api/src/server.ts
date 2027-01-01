import { serve } from "@hono/node-server";
import { createDatabase, migrateDatabase } from "@kanbranch/db";
import { API_PREFIX, createApp } from "./app";
import { loadConfig } from "./config";
import { keepForgettingDeletions } from "./deletion-expiry";
import { feedFromDatabase, LiveEvents } from "./live-events";
import { stdoutLogger as log } from "./log";
import { logMailer, smtpMailer } from "./mail";

const config = loadConfig(process.env);
if (config.migrationsDir !== undefined) {
  log.info(`Applying database migrations from ${config.migrationsDir}`);
  await migrateDatabase(config.databaseUrl, config.migrationsDir);
}
if (config.smtp === undefined) {
  log.info("SMTP_URL is not set: account emails, such as password reset links, go to this log");
}
const connection = createDatabase(config.databaseUrl);
const events = new LiveEvents(log);
void feedFromDatabase(connection, events, { log });
const shutdown = new AbortController();
keepForgettingDeletions(connection.db, {
  keepDays: config.deletedKeepDays,
  log,
  signal: shutdown.signal,
});
const app = createApp({
  db: connection.db,
  auth: config.auth,
  events,
  limits: config.limits,
  webRoot: config.webRoot,
  sourceUrl: config.sourceUrl,
  supportEmail: config.supportEmail,
  log,
  mailer: config.smtp === undefined ? logMailer(log) : smtpMailer(config.smtp),
  logRequests: true,
  signal: shutdown.signal,
  proxyHops: config.proxyHops,
});

const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) => {
  const origin = `http://${info.address}:${info.port}`;
  log.info(`KanBranch API listening on ${origin}`, { spec: `${origin}${API_PREFIX}/openapi.json` });
});

function shutDown(signal: NodeJS.Signals): void {
  log.info(`${signal} received, shutting down`);
  // Event and MCP streams would otherwise hold the server open.
  events.close();
  shutdown.abort();
  server.close((serverError) => {
    if (serverError !== undefined) {
      log.error("HTTP server did not close cleanly", { error: serverError });
    }
    connection.close().then(
      () => process.exit(serverError === undefined ? 0 : 1),
      (databaseError: unknown) => {
        log.error("Database pool did not close cleanly", { error: databaseError });
        process.exit(1);
      },
    );
  });
}

process.once("SIGINT", shutDown);
process.once("SIGTERM", shutDown);
