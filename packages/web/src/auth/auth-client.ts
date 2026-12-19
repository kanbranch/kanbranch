import { createAuthClient } from "better-auth/client";

/**
 * Better Auth's client, for signing up, in and out. Its endpoints sit beside the API, under
 * `/api/auth`, and set the session cookie the API reads.
 */
export const authClient = createAuthClient({ baseURL: `${window.location.origin}/api/auth` });

export type Session = typeof authClient.$Infer.Session;

/** A failed Better Auth call. Its message is Better Auth's, written for people. */
export class AuthError extends Error {
  override name = "AuthError";
  readonly status: number;
  /** Better Auth's name for the failure, e.g. `INVALID_TOKEN`, when it gives one. */
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface AuthClientError {
  readonly status: number;
  readonly statusText: string;
  readonly message?: string | undefined;
  readonly code?: string | undefined;
}

/**
 * The data of a Better Auth client call.
 *
 * @throws AuthError when Better Auth refuses or cannot be reached.
 */
export async function unwrapAuth<Data>(
  call: Promise<{ data: Data; error: null } | { data: null; error: AuthClientError }>,
): Promise<Data> {
  const result = await call;
  if (result.error !== null) {
    const { status, statusText, message, code } = result.error;
    throw new AuthError(
      status,
      message || statusText || `Sign-in failed with status ${status}.`,
      code,
    );
  }
  return result.data;
}
