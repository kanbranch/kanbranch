import type { WorkspaceRole } from "@kanbranch/api-client";
import { AGENT_ROLES, type AgentRole, canManageRole } from "@kanbranch/core";

/** The roles a viewer with `role` may give agents, from most to least powerful. */
export function agentRoleChoices(role: WorkspaceRole): AgentRole[] {
  return AGENT_ROLES.filter((choice) => canManageRole(role, choice));
}

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

const UNITS = [
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
] as const;

/** How long ago `time` was, in words: "just now", "5 minutes ago", "yesterday". */
export function timeAgo(time: string, now: Date): string {
  const seconds = (now.getTime() - new Date(time).getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      return relativeTime.format(-Math.floor(seconds / size), unit);
    }
  }
  return "just now";
}

/** How long until `time`, in words: "in 5 minutes", "tomorrow", "in 30 days". */
export function timeUntil(time: string, now: Date): string {
  const seconds = (new Date(time).getTime() - now.getTime()) / 1000;
  for (const [unit, size] of UNITS) {
    if (seconds >= size) {
      return relativeTime.format(Math.round(seconds / size), unit);
    }
  }
  return "in less than a minute";
}

/** When a token was last used, in words. */
export function tokenUseText(lastUsedAt: string | null, now: Date): string {
  return lastUsedAt === null ? "Never used" : `Used ${timeAgo(lastUsedAt, now)}`;
}

export function hasExpired(expiresAt: string | null, now: Date): boolean {
  return expiresAt !== null && new Date(expiresAt).getTime() <= now.getTime();
}

/** When a token stops or stopped working, in words. */
export function tokenExpiryText(expiresAt: string, now: Date): string {
  return hasExpired(expiresAt, now)
    ? `Expired ${timeAgo(expiresAt, now)}`
    : `Expires ${timeUntil(expiresAt, now)}`;
}

/** How long a new token may last, as managers choose it. */
export const TOKEN_LIFETIMES = ["never", "30d", "90d", "1y"] as const;
export type TokenLifetime = (typeof TOKEN_LIFETIMES)[number];

export const TOKEN_LIFETIME_LABELS: Record<TokenLifetime, string> = {
  never: "Never expires",
  "30d": "Expires in 30 days",
  "90d": "Expires in 90 days",
  "1y": "Expires in a year",
};

const LIFETIME_DAYS: Record<TokenLifetime, number | null> = {
  never: null,
  "30d": 30,
  "90d": 90,
  "1y": 365,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a token made at `now` with this lifetime expires, as the API takes it: null for never. */
export function expiryOf(lifetime: TokenLifetime, now: Date): string | null {
  const days = LIFETIME_DAYS[lifetime];
  return days === null ? null : new Date(now.getTime() + days * DAY_MS).toISOString();
}
