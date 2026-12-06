import { describe, expect, it } from "vitest";
import { agentRoleChoices, timeAgo, tokenUseText } from "./agent-text";

describe("agentRoleChoices", () => {
  it("offers managers the agent roles up to their own", () => {
    expect(agentRoleChoices("owner")).toEqual(["admin", "member"]);
    expect(agentRoleChoices("admin")).toEqual(["admin", "member"]);
    expect(agentRoleChoices("member")).toEqual([]);
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-06T12:00:00.000Z");

  it("counts in the largest whole unit", () => {
    expect(timeAgo("2026-12-06T11:59:30.000Z", now)).toBe("just now");
    expect(timeAgo("2026-12-06T11:55:00.000Z", now)).toBe("5 minutes ago");
    expect(timeAgo("2026-12-06T10:30:00.000Z", now)).toBe("1 hour ago");
    expect(timeAgo("2026-12-05T09:00:00.000Z", now)).toBe("yesterday");
    expect(timeAgo("2026-11-26T12:00:00.000Z", now)).toBe("10 days ago");
  });

  it("treats clock skew into the future as now", () => {
    expect(timeAgo("2026-12-06T12:00:05.000Z", now)).toBe("just now");
  });
});

describe("tokenUseText", () => {
  it("says whether and when a token was used", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    expect(tokenUseText(null, now)).toBe("Never used");
    expect(tokenUseText("2026-12-06T11:58:00.000Z", now)).toBe("Used 2 minutes ago");
  });
});
