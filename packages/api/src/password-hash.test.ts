import { hashPassword as formerHash } from "better-auth/crypto";
import { describe, expect, it } from "vitest";
import {
  hashPassword,
  isOutdatedHash,
  PASSWORD_SCRYPT,
  type ScryptSettings,
  verifyPassword,
} from "./password-hash";

const PASSWORD = "correct horse battery staple";
const CHEAP: ScryptSettings = { N: 2, r: 1, p: 1 };

describe("password hashes", () => {
  it("carry the settings they were made with, and a salt of their own", async () => {
    const hash = await hashPassword(PASSWORD);

    expect(hash).toMatch(/^scrypt:65536:8:2:[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await verifyPassword(hash, PASSWORD)).toBe(true);
    expect(await verifyPassword(hash, `${PASSWORD}r`)).toBe(false);
    expect(await hashPassword(PASSWORD)).not.toBe(hash);
  });

  it("work after the settings change, and say they are outdated", async () => {
    const cheap = await hashPassword(PASSWORD, CHEAP);

    expect(await verifyPassword(cheap, PASSWORD)).toBe(true);
    expect(isOutdatedHash(cheap, CHEAP)).toBe(false);
    expect(isOutdatedHash(cheap, PASSWORD_SCRYPT)).toBe(true);
  });

  it("include Better Auth's, made before ours", async () => {
    const former = await formerHash(PASSWORD);

    expect(await verifyPassword(former, PASSWORD)).toBe(true);
    expect(await verifyPassword(former, "wrong")).toBe(false);
    expect(isOutdatedHash(former)).toBe(true);
  });

  it("take the same password however its characters are composed", async () => {
    const hash = await hashPassword("contrase\u00f1a", CHEAP);

    expect(await verifyPassword(hash, "contrasen\u0303a")).toBe(true);
  });

  it("in an unknown format are an error, never a wrong password", async () => {
    await expect(verifyPassword("md5:abc", PASSWORD)).rejects.toThrow("no known format");
  });
});
