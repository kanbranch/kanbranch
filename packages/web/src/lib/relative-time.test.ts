import { describe, expect, it } from "vitest";
import { timeAgo, timeUntil } from "./relative-time";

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
