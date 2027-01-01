import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Database } from "@kanbranch/db";
import type { AuthSettings } from "../auth";
import { OIDC_PROVIDER_ID } from "../oidc";
import type { AppEnv } from "../principal";
import { createRouter } from "../problem";
import { SIGN_UP_POLICIES, signUpPolicyNow } from "../sign-ups";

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
    supportEmail: z.email().nullable().openapi({
      description: "Where to write for help with this server, or null when its operator set none.",
    }),
    signInProviders: z.array(signInProviderSchema).openapi({
      description: "Who else people may sign in through, besides an email and a password.",
    }),
    signUps: z.enum(SIGN_UP_POLICIES).openapi({
      description:
        "Who may make an account with an email and a password now: anyone, or only people `invited` to a workspace. A server that takes only those is `open` until it has its first account.",
    }),
  })
  .openapi("About");

const aboutRoute = createRoute({
  method: "get",
  path: ABOUT_PATH,
  tags: ["System"],
  summary: "Tell where this server's source code is, where to ask for help, and how to sign in",
  security: [],
  responses: {
    200: {
      description: "About this server.",
      content: { "application/json": { schema: aboutSchema } },
    },
  },
});

export function aboutRoutes({
  db,
  sourceUrl,
  supportEmail,
  auth: { oidc, signUps = "open" },
}: {
  db: Database;
  sourceUrl: string | undefined;
  supportEmail: string | undefined;
  auth: AuthSettings;
}): OpenAPIHono<AppEnv> {
  const signInProviders = oidc === undefined ? [] : [{ id: OIDC_PROVIDER_ID, name: oidc.name }];
  return createRouter().openapi(aboutRoute, async (c) =>
    c.json(
      {
        sourceUrl: sourceUrl ?? null,
        supportEmail: supportEmail ?? null,
        signInProviders,
        signUps: await signUpPolicyNow(db, signUps),
      },
      200,
    ),
  );
}
