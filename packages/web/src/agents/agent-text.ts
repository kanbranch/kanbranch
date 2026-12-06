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

/** When a token was last used, in words. */
export function tokenUseText(lastUsedAt: string | null, now: Date): string {
  return lastUsedAt === null ? "Never used" : `Used ${timeAgo(lastUsedAt, now)}`;
}
