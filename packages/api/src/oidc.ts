import { type GenericOAuthUserInfo, genericOAuth } from "better-auth/plugins/generic-oauth";
import { fittingAccountName } from "./account-name";

/** An OpenID Connect provider people may sign in through, such as a company's. */
export interface OidcSettings {
  /** The provider's issuer URL, below which its discovery document is. */
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string;
  /** What people call the provider, for the button that signs in through it. */
  readonly name: string;
}

/** The provider's id in Better Auth, which ends its callback's path: `/callback/oidc`. */
export const OIDC_PROVIDER_ID = "oidc";

/**
 * Better Auth's plugin that signs people in through `provider`. Only signed ID tokens count, and
 * signing out of KanBranch leaves the provider's own session alone.
 *
 * Accounts are known by issuer and subject, since another issuer gives the same subjects to
 * other people: after changing it, nobody gets into someone else's account.
 */
export function oidcSignIn({ issuer, clientId, clientSecret }: OidcSettings) {
  const base = issuer.replace(/\/+$/, "");
  return genericOAuth({
    config: [
      {
        providerId: OIDC_PROVIDER_ID,
        discoveryUrl: `${base}/.well-known/openid-configuration`,
        requireIdTokenVerification: true,
        clientId,
        clientSecret,
        tokenEndpointAuth: { method: "client_secret_basic" },
        scopes: ["openid", "email", "profile"],
        disableProviderLogout: true,
        accountSubject: ({ profile }) => accountIdOf(base, profile),
        mapProfileToUser: (profile) => ({ name: nameOf(profile), image: undefined }),
      },
    ],
  });
}

function accountIdOf(issuer: string, { sub }: GenericOAuthUserInfo): string {
  if (sub === undefined || sub === null || sub === "") {
    throw new Error("The OIDC provider named no subject.");
  }
  return `${issuer}#${sub}`;
}

/** The person's name, or what comes closest, as not every provider shares it, made to fit. */
function nameOf({ name, preferred_username, email }: GenericOAuthUserInfo): string {
  for (const candidate of [name, preferred_username]) {
    const fitting = typeof candidate === "string" ? fittingAccountName(candidate) : "";
    if (fitting !== "") {
      return fitting;
    }
  }
  return fittingAccountName(email?.split("@", 1)[0] ?? "");
}
