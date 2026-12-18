import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppEnv } from "../principal";
import { createRouter } from "../problem";

/** Below the API's prefix. Answers without a session, so the sign-in page can show it too. */
export const ABOUT_PATH = "/about";

const aboutSchema = z
  .object({
    sourceUrl: z.url().nullable().openapi({
      description:
        "Where to get the source code of this server, changes included, or null when its operator set none.",
    }),
  })
  .openapi("About");

const aboutRoute = createRoute({
  method: "get",
  path: ABOUT_PATH,
  tags: ["System"],
  summary: "Tell where this server's source code is",
  security: [],
  responses: {
    200: {
      description: "About this server.",
      content: { "application/json": { schema: aboutSchema } },
    },
  },
});

export function aboutRoutes({ sourceUrl }: { sourceUrl: string | undefined }): OpenAPIHono<AppEnv> {
  return createRouter().openapi(aboutRoute, (c) => c.json({ sourceUrl: sourceUrl ?? null }, 200));
}
