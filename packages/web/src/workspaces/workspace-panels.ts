/** What a workspace's window shows, opened from its page's bar. */
export const WORKSPACE_PANELS = ["members", "agents", "levels", "settings"] as const;
export type WorkspacePanel = (typeof WORKSPACE_PANELS)[number];

/** Each panel's name, as its window's title. */
export const PANEL_TITLES: Readonly<Record<WorkspacePanel, string>> = {
  members: "Members",
  agents: "Agents",
  levels: "Levels",
  settings: "Workspace settings",
};

/** Each panel's name in the window's tabs, where the workspace goes without saying. */
export const PANEL_TABS: Readonly<Record<WorkspacePanel, string>> = {
  ...PANEL_TITLES,
  settings: "Settings",
};
