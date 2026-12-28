import type { Agent, Contributor, WorkspaceRole } from "@kanbranch/api-client";
import { AGENT_ROLES, type AgentRole, canManageRole } from "@kanbranch/core";
import { timeAgo, timeUntil } from "@/lib/relative-time";

/** The roles a viewer with `role` may give agents, from most to least powerful. */
export function agentRoleChoices(role: WorkspaceRole): AgentRole[] {
  return AGENT_ROLES.filter((choice) => canManageRole(role, choice));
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

/** When an agent or token was made and by whom, in words. */
export function createdText(
  { createdAt, createdBy }: { readonly createdAt: string; readonly createdBy?: Contributor },
  now: Date,
): string {
  const made = `Created ${timeAgo(createdAt, now)}`;
  return createdBy === undefined ? made : `${made} by ${createdBy.name}`;
}

/** The names of the agents that have a working token the user issued. */
export function agentsWithTokensOf(userId: string, agents: readonly Agent[], now: Date): string[] {
  return agents
    .filter(({ tokens }) =>
      tokens.some((token) => token.createdBy?.id === userId && !hasExpired(token.expiresAt, now)),
    )
    .map(({ name }) => name);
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
