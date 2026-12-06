import { describe, expect, it } from "vitest";
import { bearerToken, createApiToken, hashApiToken } from "./api-tokens";

describe("createApiToken", () => {
  it("makes distinct prefixed tokens whose hint is their start", () => {
    const first = createApiToken();
    const second = createApiToken();

    expect(first.secret).toMatch(/^kb_[\w-]{43}$/);
    expect(first.secret).not.toBe(second.secret);
    expect(first.hint).toBe(first.secret.slice(0, 8));
    expect(first.hash).toBe(hashApiToken(first.secret));
    expect(first.hash).not.toBe(second.hash);
  });
});

describe("bearerToken", () => {
  it("reads the token of a bearer header in any case", () => {
    expect(bearerToken("Bearer kb_abc")).toBe("kb_abc");
    expect(bearerToken("bearer  kb_abc ")).toBe("kb_abc");
  });

  it("refuses other schemes and malformed values", () => {
    expect(bearerToken("Basic YWRhOnB3")).toBeUndefined();
    expect(bearerToken("Bearer")).toBeUndefined();
    expect(bearerToken("Bearer a b")).toBeUndefined();
    expect(bearerToken("kb_abc")).toBeUndefined();
  });
});
