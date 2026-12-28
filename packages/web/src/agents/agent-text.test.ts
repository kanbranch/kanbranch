import type { Agent, ApiToken } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import {
  agentRoleChoices,
  agentsWithTokensOf,
  createdText,
  expiryOf,
  hasExpired,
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

describe("who made agents and tokens", () => {
  const now = new Date("2026-12-06T12:00:00.000Z");
  const createdAt = "2026-12-06T09:00:00.000Z";
  const token = (by: string, expiresAt: string | null = null): ApiToken => ({
    id: by,
    hint: "kb_ab",
    createdBy: { id: by, name: by, kind: "person" },
    createdAt,
    lastUsedAt: null,
    expiresAt,
  });
  const agent = (name: string, tokens: ApiToken[]): Agent => ({
    id: name,
    workspaceId: "workspace",
    name,
    role: "member",
    createdAt,
    tokens,
  });

  it("names who made one, when known", () => {
    expect(createdText(token("Bea"), now)).toBe("Created 3 hours ago by Bea");
    expect(createdText({ createdAt }, now)).toBe("Created 3 hours ago");
  });

  it("finds the agents with a working token someone issued", () => {
    const agents = [
      agent("Planner", [token("ada"), token("bea")]),
      agent("Butler", [token("ada")]),
      agent("Old", [token("bea", createdAt)]),
    ];
    expect(agentsWithTokensOf("bea", agents, now)).toEqual(["Planner"]);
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
