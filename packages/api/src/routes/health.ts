import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { type Database, pingDatabase } from "@kanbranch/db";
import type { Logger } from "../log";
import type { AppEnv } from "../principal";
import { createRouter } from "../problem";

const DATABASE_TIMEOUT_MS = 2_000;

const healthSchema = z
  .object({
    status: z.enum(["ok", "unavailable"]),
    database: z.enum(["ok", "unreachable"]),
  })
  .openapi("Health");

const healthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["System"],
  summary: "Report whether the API and its database are up",
  security: [],
  responses: {
    200: {
      description: "The API and its database are up.",
      content: { "application/json": { schema: healthSchema } },
    },
    503: {
      description: "The database did not answer in time.",
      content: { "application/json": { schema: healthSchema } },
    },
  },
});

/** The health check, which logs to `log` why the database is unreachable when it is. */
export function healthRoutes({ db, log }: { db: Database; log: Logger }): OpenAPIHono<AppEnv> {
  return createRouter().openapi(healthRoute, async (c) => {
    if (await isDatabaseReachable(db, log)) {
      return c.json({ status: "ok", database: "ok" } as const, 200);
    }
    return c.json({ status: "unavailable", database: "unreachable" } as const, 503);
  });
}

async function isDatabaseReachable(db: Database, log: Logger): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`No answer within ${DATABASE_TIMEOUT_MS} ms.`)),
      DATABASE_TIMEOUT_MS,
    );
  });

  try {
    await Promise.race([pingDatabase(db), timeout]);
    return true;
  } catch (error) {
    log.warn("Health check: database unreachable", { error });
    return false;
  } finally {
    clearTimeout(timer);
  }
}
