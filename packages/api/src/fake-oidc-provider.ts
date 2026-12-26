import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { OidcSettings } from "./oidc";

// Test-only: an OpenID Connect provider that signs in, without asking, whoever it is told to.

/** What the provider says about a person. */
export interface FakeIdentity {
  readonly sub: string;
  readonly email?: string;
  readonly email_verified?: boolean;
  readonly name?: string;
  readonly preferred_username?: string;
}

export interface FakeOidcProvider {
  /** Settings that make the app use it. */
  readonly settings: OidcSettings;
  /**
   * Who signs in from now on, or null for someone who turns the sign-in down. With
   * `onlyUserInfo`, ID tokens hold the subject alone and the user info endpoint the rest.
   */
  signsIn(identity: FakeIdentity | null, options?: { onlyUserInfo?: boolean }): void;
  /** Signs ID tokens with a key it doesn't publish, as a forger would. */
  forgeTokens(): void;
  close(): Promise<void>;
}

const KEY_ID = "fake";
const CLIENT_ID = "kanbranch";
const CLIENT_SECRET = "a secret: with/special characters";

/** Starts the provider on `port` of loopback, by default a free one. */
export async function startFakeOidcProvider(port = 0): Promise<FakeOidcProvider> {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const forger = generateKeyPairSync("rsa", { modulusLength: 2048 });
  let signingKey = keys.privateKey;
  let identity: FakeIdentity | null = null;
  let onlyUserInfo = false;
  /** Who each access token was given for. */
  const accessTokens = new Map<string, FakeIdentity>();
  /** Sign-ins whose code nobody exchanged yet, by code. */
  const grants = new Map<
    string,
    { identity: FakeIdentity; nonce: string | null; challenge: string | null }
  >();

  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", issuer);
    const answer = (body: unknown, status = 200) => {
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(body));
    };
    switch (url.pathname) {
      case "/.well-known/openid-configuration":
        return answer({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          userinfo_endpoint: `${issuer}/userinfo`,
          jwks_uri: `${issuer}/jwks`,
          id_token_signing_alg_values_supported: ["RS256"],
        });
      case "/jwks":
        return answer({
          keys: [
            { ...keys.publicKey.export({ format: "jwk" }), kid: KEY_ID, alg: "RS256", use: "sig" },
          ],
        });
      case "/authorize": {
        const back = new URL(url.searchParams.get("redirect_uri") ?? "");
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        if (identity === null) {
          back.searchParams.set("error", "access_denied");
        } else {
          const code = randomUUID();
          grants.set(code, {
            identity,
            nonce: url.searchParams.get("nonce"),
            challenge: url.searchParams.get("code_challenge"),
          });
          back.searchParams.set("code", code);
        }
        response.writeHead(302, { Location: back.href });
        return response.end();
      }
      case "/token": {
        const form = new URLSearchParams(await bodyOf(request));
        const code = form.get("code") ?? "";
        const grant = grants.get(code);
        grants.delete(code);
        const challenge = createHash("sha256")
          .update(form.get("code_verifier") ?? "")
          .digest("base64url");
        if (request.headers.authorization !== basicCredentials()) {
          return answer({ error: "invalid_client" }, 401);
        }
        if (grant === undefined || grant.challenge !== challenge) {
          return answer({ error: "invalid_grant" }, 400);
        }
        const now = Math.floor(Date.now() / 1000);
        const claims = {
          ...(onlyUserInfo ? { sub: grant.identity.sub } : grant.identity),
          iss: issuer,
          aud: CLIENT_ID,
          iat: now,
          exp: now + 300,
          nonce: grant.nonce,
        };
        const content = `${encoded({ alg: "RS256", kid: KEY_ID })}.${encoded(claims)}`;
        const signature = sign("sha256", Buffer.from(content), signingKey).toString("base64url");
        const accessToken = randomUUID();
        accessTokens.set(accessToken, grant.identity);
        return answer({
          access_token: accessToken,
          token_type: "Bearer",
          expires_in: 300,
          id_token: `${content}.${signature}`,
        });
      }
      case "/userinfo": {
        const known = accessTokens.get(request.headers.authorization?.split(" ")[1] ?? "");
        return known === undefined ? answer({ error: "invalid_token" }, 401) : answer(known);
      }
      default:
        return answer({ error: "not_found" }, 404);
    }
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    settings: { issuer, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, name: "Acme ID" },
    signsIn(next, options = {}) {
      identity = next;
      onlyUserInfo = options.onlyUserInfo ?? false;
    },
    forgeTokens() {
      signingKey = forger.privateKey;
    },
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error === undefined ? resolve() : reject(error)));
        server.closeAllConnections();
      }),
  };
}

function encoded(part: unknown): string {
  return Buffer.from(JSON.stringify(part)).toString("base64url");
}

/** The client's credentials as OAuth has them sent: form-encoded, then as Basic ones. */
function basicCredentials(): string {
  const encode = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);
  const pair = `${encode(CLIENT_ID)}:${encode(CLIENT_SECRET)}`;
  return `Basic ${Buffer.from(pair).toString("base64")}`;
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body += String(chunk);
  }
  return body;
}
