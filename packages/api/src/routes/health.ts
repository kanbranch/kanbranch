import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { type Database, pingDatabase } from "@kanbranch/db";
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

export function healthRoutes({ db }: { db: Database }): OpenAPIHono<AppEnv> {
  return createRouter().openapi(healthRoute, async (c) => {
    if (await isDatabaseReachable(db)) {
      return c.json({ status: "ok", database: "ok" } as const, 200);
    }
    return c.json({ status: "unavailable", database: "unreachable" } as const, 503);
  });
}

async function isDatabaseReachable(db: Database): Promise<boolean> {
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
    console.warn("Health check: database unreachable.", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
