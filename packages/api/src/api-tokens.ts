import { createHash, randomBytes } from "node:crypto";

/** Marks KanBranch tokens, so people and secret scanners can recognize them. */
const TOKEN_PREFIX = "kb_";

/** Characters of a token kept in the clear, to tell tokens apart. */
const HINT_LENGTH = 8;

/** A token just made. Only `hash` and `hint` are stored; `secret` goes to the caller once. */
export interface NewApiToken {
  readonly secret: string;
  readonly hash: string;
  readonly hint: string;
}

/** Makes a token from 256 random bits. */
export function createApiToken(): NewApiToken {
  const secret = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { secret, hash: hashApiToken(secret), hint: secret.slice(0, HINT_LENGTH) };
}

/**
 * What the database keeps of a token. A fast hash is enough: tokens are random, so there is
 * no dictionary to try, unlike passwords.
 */
export function hashApiToken(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** The token in an `Authorization: Bearer <token>` header, or undefined for any other value. */
export function bearerToken(authorization: string): string | undefined {
  return /^Bearer +(\S+) *$/i.exec(authorization)?.[1];
}
