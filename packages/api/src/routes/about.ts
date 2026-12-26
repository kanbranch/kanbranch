import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import { OIDC_PROVIDER_ID, type OidcSettings } from "../oidc";
import type { AppEnv } from "../principal";
import { createRouter } from "../problem";

/** Below the API's prefix. Answers without a session, so the sign-in page can show it too. */
export const ABOUT_PATH = "/about";

const signInProviderSchema = z
  .object({
    id: z.string().openapi({ description: "What to start a sign-in with it by." }),
    name: z.string().openapi({ description: "What people call it.", example: "Acme" }),
  })
  .openapi("SignInProvider");

const aboutSchema = z
  .object({
    sourceUrl: z.url().nullable().openapi({
      description:
        "Where to get the source code of this server, changes included, or null when its operator set none.",
    }),
    signInProviders: z.array(signInProviderSchema).openapi({
      description: "Who else people may sign in through, besides an email and a password.",
    }),
  })
  .openapi("About");

const aboutRoute = createRoute({
  method: "get",
  path: ABOUT_PATH,
  tags: ["System"],
  summary: "Tell where this server's source code is, and how to sign in",
  security: [],
  responses: {
    200: {
      description: "About this server.",
      content: { "application/json": { schema: aboutSchema } },
    },
  },
});

export function aboutRoutes({
  sourceUrl,
  oidc,
}: {
  sourceUrl: string | undefined;
  oidc: OidcSettings | undefined;
}): OpenAPIHono<AppEnv> {
  const signInProviders = oidc === undefined ? [] : [{ id: OIDC_PROVIDER_ID, name: oidc.name }];
  return createRouter().openapi(aboutRoute, (c) =>
    c.json({ sourceUrl: sourceUrl ?? null, signInProviders }, 200),
  );
}
