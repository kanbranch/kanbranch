import { randomBytes, scrypt } from "node:crypto";
import { isSameSecret } from "./same-secret";

/** What a hash costs to make, and so to guess: `128 * N * r` bytes of memory, `p` times over. */
export interface ScryptSettings {
  readonly N: number;
  readonly r: number;
  readonly p: number;
}

/**
 * One of the settings OWASP recommends: 64 MB a hash. As strong as N = 2^17 with p = 1, which
 * takes twice the memory, and Node makes up to 4 hashes at once.
 */
export const PASSWORD_SCRYPT: ScryptSettings = { N: 2 ** 16, r: 8, p: 2 };

/** Better Auth's own, which hashes without settings (`salt:key`) were made with. */
const FORMER_SCRYPT: ScryptSettings = { N: 2 ** 14, r: 16, p: 1 };

const SALT_BYTES = 16;
const KEY_BYTES = 64;

interface StoredHash {
  readonly settings: ScryptSettings;
  readonly salt: string;
  readonly key: string;
}

/**
 * Hashes a password with a salt of its own, as `scrypt:N:r:p:salt:key`. The settings go with it,
 * so they can change later without breaking the hashes already stored.
 */
export async function hashPassword(
  password: string,
  settings: ScryptSettings = PASSWORD_SCRYPT,
): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString("hex");
  const key = await deriveKey(password, salt, settings);
  return ["scrypt", settings.N, settings.r, settings.p, salt, key].join(":");
}

/**
 * Whether `password` is the one `hash` was made from, whatever its settings.
 *
 * @throws Error when `hash` is no hash of ours.
 */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  const { settings, salt, key } = parseHash(hash);
  return isSameSecret(await deriveKey(password, salt, settings), key);
}

/** Whether `hash` was made with other settings than `settings`, so it should be made again. */
export function isOutdatedHash(hash: string, settings: ScryptSettings = PASSWORD_SCRYPT): boolean {
  const { N, r, p } = parseHash(hash).settings;
  return N !== settings.N || r !== settings.r || p !== settings.p;
}

function parseHash(hash: string): StoredHash {
  const former = /^([0-9a-f]+):([0-9a-f]+)$/.exec(hash);
  if (former !== null) {
    const [, salt = "", key = ""] = former;
    return { settings: FORMER_SCRYPT, salt, key };
  }
  const current = /^scrypt:(\d+):(\d+):(\d+):([0-9a-f]+):([0-9a-f]+)$/.exec(hash);
  if (current === null) {
    throw new Error("A stored password hash is in no known format.");
  }
  const [, N, r, p, salt = "", key = ""] = current;
  return { settings: { N: Number(N), r: Number(r), p: Number(p) }, salt, key };
}

function deriveKey(password: string, salt: string, { N, r, p }: ScryptSettings): Promise<string> {
  return new Promise((resolve, reject) => {
    // The same password may be typed as different characters on other keyboards.
    const text = password.normalize("NFKC");
    // Node refuses to use more than 32 MB unless told: this is all that scrypt needs.
    const options = { N, r, p, maxmem: 128 * r * (N + p + 2) };
    scrypt(text, salt, KEY_BYTES, options, (error, key) =>
      error === null ? resolve(key.toString("hex")) : reject(error),
    );
  });
}
