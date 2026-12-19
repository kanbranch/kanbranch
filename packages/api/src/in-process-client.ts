import { z } from "@hono/zod-openapi";
import { API_PREFIX } from "./app";
import { AUTH_PREFIX } from "./auth";

export interface InProcessResponse<Body> {
  readonly status: number;
  readonly body: Body;
}

/**
 * Calls an app in the same process, without a server. Paths are relative to `/api/v1`.
 *
 * Bodies are parsed, not validated: `Body` is what the caller expects, so check `status` first.
 */
export interface InProcessClient {
  get<Body = unknown>(path: string): Promise<InProcessResponse<Body>>;
  post<Body = unknown>(path: string, body?: unknown): Promise<InProcessResponse<Body>>;
  put<Body = unknown>(path: string, body?: unknown): Promise<InProcessResponse<Body>>;
  /** @param headers More headers to send, such as `If-Match`. */
  patch<Body = unknown>(
    path: string,
    body?: unknown,
    headers?: Readonly<Record<string, string>>,
  ): Promise<InProcessResponse<Body>>;
  delete<Body = unknown>(path: string): Promise<InProcessResponse<Body>>;
  /** GETs `path` and returns the response unread, e.g. to follow an event stream. */
  stream(path: string): Promise<Response>;
}

/** What the client needs of an app: `createApp`'s result, or any Hono app. */
export interface RequestHandler {
  request(path: string, init: RequestInit): Response | Promise<Response>;
}

/** How a client proves who it is: a person's session cookie, or an agent's API token. */
export type ClientCredential = { readonly cookie: string } | { readonly token: string };

/** A client with a session, and the id of the user it acts as. */
export interface SignedInClient extends InProcessClient {
  readonly userId: string;
}

export interface Credentials {
  readonly email: string;
  readonly password: string;
}

/** Better Auth refused to sign a user up or in. */
export class SignInError extends Error {
  override name = "SignInError";
  readonly status: number;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
  }
}

/**
 * A client for `app`. Without `credential`, `/api/v1` answers it with 401; `signUp` and
 * `signIn` return clients with a session.
 */
export function inProcessClient(
  app: RequestHandler,
  credential?: ClientCredential,
): InProcessClient {
  function request(
    method: string,
    path: string,
    body?: unknown,
    extraHeaders: Readonly<Record<string, string>> = {},
  ): Promise<Response> {
    const headers = new Headers(extraHeaders);
    if (credential !== undefined && "cookie" in credential) {
      headers.set("Cookie", credential.cookie);
    }
    if (credential !== undefined && "token" in credential) {
      headers.set("Authorization", `Bearer ${credential.token}`);
    }
    if (body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    return Promise.resolve(
      app.request(`${API_PREFIX}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }

  async function send<Body>(
    method: string,
    path: string,
    body?: unknown,
    headers?: Readonly<Record<string, string>>,
  ) {
    const response = await request(method, path, body, headers);
    const text = await response.text();
    return { status: response.status, body: (text === "" ? undefined : JSON.parse(text)) as Body };
  }

  return {
    get: (path) => send("GET", path),
    post: (path, body) => send("POST", path, body),
    put: (path, body) => send("PUT", path, body),
    patch: (path, body, headers) => send("PATCH", path, body, headers),
    delete: (path) => send("DELETE", path),
    stream: (path) => request("GET", path),
  };
}

/**
 * Creates a user with an email and password, and returns a client signed in as them.
 *
 * @throws SignInError when Better Auth refuses, e.g. because the email is taken.
 */
export async function signUp(
  app: RequestHandler,
  user: Credentials & { readonly name: string },
): Promise<SignedInClient> {
  return startSession(app, "/sign-up/email", user);
}

/**
 * Returns a client signed in as an existing user.
 *
 * @throws SignInError when Better Auth refuses, e.g. for a wrong password.
 */
export async function signIn(
  app: RequestHandler,
  credentials: Credentials,
): Promise<SignedInClient> {
  return startSession(app, "/sign-in/email", credentials);
}

/** What Better Auth's sign-up and sign-in endpoints answer, as far as we need it. */
const sessionStartSchema = z.object({ user: z.object({ id: z.string() }) });

/** Posts to a Better Auth endpoint that starts a session, and returns a client using it. */
async function startSession(
  app: RequestHandler,
  path: string,
  body: unknown,
): Promise<SignedInClient> {
  const response = await app.request(`${AUTH_PREFIX}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new SignInError(
      response.status,
      `${path} answered ${response.status}: ${await response.text()}`,
    );
  }
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]);
  if (cookies.length === 0) {
    throw new SignInError(response.status, `${path} set no session cookie.`);
  }
  const { user } = sessionStartSchema.parse(await response.json());
  return { ...inProcessClient(app, { cookie: cookies.join("; ") }), userId: user.id };
}
