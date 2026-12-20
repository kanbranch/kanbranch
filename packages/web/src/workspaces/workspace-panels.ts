/**
 * What a workspace's window shows, opened from its page's bar, in its tabs' order: who is in the
 * workspace, then how it works, from `FIRST_SETTINGS_PANEL` on.
 */
export const WORKSPACE_PANELS = [
  "members",
  "agents",
  "settings",
  "columns",
  "levels",
  "tags",
] as const;
export type WorkspacePanel = (typeof WORKSPACE_PANELS)[number];

/** The tab a line sets apart from those before it. */
export const FIRST_SETTINGS_PANEL: WorkspacePanel = "settings";

/** Each panel's name, as its window's title. */
export const PANEL_TITLES: Readonly<Record<WorkspacePanel, string>> = {
  members: "Members",
  agents: "Agents",
  settings: "Workspace settings",
  columns: "Columns for new boards",
  levels: "Levels",
  tags: "Tags",
};

/** Each panel's name in the window's tabs, where the workspace goes without saying. */
export const PANEL_TABS: Readonly<Record<WorkspacePanel, string>> = {
  ...PANEL_TITLES,
  settings: "Settings",
  columns: "Columns",
};
