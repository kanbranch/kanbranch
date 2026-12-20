import { describe, expect, it } from "vitest";
import {
  agentRoleChoices,
  expiryOf,
  hasExpired,
  timeAgo,
  timeUntil,
  tokenExpiryText,
  tokenUseText,
} from "./agent-text";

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

describe("timeUntil", () => {
  const now = new Date("2026-12-06T12:00:00.000Z");

  it("counts in the nearest whole unit", () => {
    expect(timeUntil("2026-12-06T12:00:30.000Z", now)).toBe("in less than a minute");
    expect(timeUntil("2026-12-06T12:05:00.000Z", now)).toBe("in 5 minutes");
    expect(timeUntil("2026-12-07T13:00:00.000Z", now)).toBe("tomorrow");
    expect(timeUntil("2027-01-05T11:59:00.000Z", now)).toBe("in 30 days");
  });
});

describe("token expiry", () => {
  const now = new Date("2026-12-06T12:00:00.000Z");

  it("says when a token stops working, or since when it has", () => {
    expect(tokenExpiryText("2026-12-16T12:00:00.000Z", now)).toBe("Expires in 10 days");
    expect(tokenExpiryText("2026-12-06T09:00:00.000Z", now)).toBe("Expired 3 hours ago");
    expect(hasExpired("2026-12-06T12:00:00.000Z", now)).toBe(true);
    expect(hasExpired(null, now)).toBe(false);
  });

  it("turns a lifetime into the time the API takes", () => {
    expect(expiryOf("never", now)).toBeNull();
    expect(expiryOf("30d", now)).toBe("2027-01-05T12:00:00.000Z");
    expect(expiryOf("1y", now)).toBe("2027-12-06T12:00:00.000Z");
  });
});

describe("tokenUseText", () => {
  it("says whether and when a token was used", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    expect(tokenUseText(null, now)).toBe("Never used");
    expect(tokenUseText("2026-12-06T11:58:00.000Z", now)).toBe("Used 2 minutes ago");
  });
});
