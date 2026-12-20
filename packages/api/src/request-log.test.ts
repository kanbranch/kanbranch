import { describe, expect, it } from "vitest";
import { AUTH_PREFIX } from "./auth";
import { loggedPath } from "./request-log";

describe("loggedPath", () => {
  it("hides the token of password reset links", () => {
    expect(loggedPath(`${AUTH_PREFIX}/reset-password/abc123`)).toBe(
      `${AUTH_PREFIX}/reset-password/:token`,
    );
  });

  it("keeps other paths as they are", () => {
    for (const path of [
      `${AUTH_PREFIX}/reset-password`,
      `${AUTH_PREFIX}/request-password-reset`,
      "/api/v1/boards/01a28ab1-7d12-7ef7-8390-3be33cbc5204",
    ]) {
      expect(loggedPath(path)).toBe(path);
    }
  });
});
