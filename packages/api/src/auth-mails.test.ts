import { describe, expect, it } from "vitest";
import { withoutCallbackQuery } from "./auth-mails";

describe("withoutCallbackQuery", () => {
  const verify = "https://kanbranch.example.com/api/auth/verify-email?token=abc";

  it("leads to the callback's page without its query", () => {
    const callback = "https://kanbranch.example.com/confirm-email?change=approved";
    const link = new URL(
      withoutCallbackQuery(`${verify}&callbackURL=${encodeURIComponent(callback)}`),
    );

    expect(link.searchParams.get("token")).toBe("abc");
    expect(link.searchParams.get("callbackURL")).toBe(
      "https://kanbranch.example.com/confirm-email",
    );
  });

  it("keeps a relative callback relative, and a link without one as it is", () => {
    const link = new URL(
      withoutCallbackQuery(`${verify}&callbackURL=%2Fconfirm-email%3Fchange%3D1`),
    );

    expect(link.searchParams.get("callbackURL")).toBe("/confirm-email");
    expect(withoutCallbackQuery(verify)).toBe(verify);
  });
});
