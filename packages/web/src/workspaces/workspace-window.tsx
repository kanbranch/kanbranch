import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import {
  BotIcon,
  ChartNoAxesColumnIncreasingIcon,
  Columns3Icon,
  SettingsIcon,
  TagIcon,
  UsersIcon,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { AgentsPanel } from "@/agents/agents-panel";
import { workspaceQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { FloatingWindow } from "@/components/floating-window";
import { PAGE_BAR_WINDOW_TOKENS, PageBarDivider } from "@/components/page-bar";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { WindowTab, WindowTabs } from "@/components/window-tabs";
import { useAppWindows, useShownWindow, workspaceWindowOf } from "@/layout/app-windows";
import { LevelsPanel } from "@/levels/levels-panel";
import { choiceOf } from "@/lib/choice";
import { MembersPanel } from "@/members/members-panel";
import { TagsPanel } from "@/tags/tags-panel";
import { NewBoardColumnsPanel } from "./new-board-columns-panel";
import {
  FIRST_SETTINGS_PANEL,
  PANEL_TABS,
  PANEL_TITLES,
  WORKSPACE_PANELS,
  type WorkspacePanel,
} from "./workspace-panels";
import { WorkspaceSettingsPanel } from "./workspace-settings-panel";

const PANEL_ICONS: Readonly<Record<WorkspacePanel, ReactNode>> = {
  members: <UsersIcon aria-hidden />,
  agents: <BotIcon aria-hidden />,
  settings: <SettingsIcon aria-hidden />,
  columns: <Columns3Icon aria-hidden />,
  levels: <ChartNoAxesColumnIncreasingIcon aria-hidden />,
  tags: <TagIcon aria-hidden />,
};

/**
 * The window a workspace's bar opens, showing its members, agents, settings, columns for new
 * boards, levels or tags, one at a time.
 * Tabs under its title switch between them too, unless `tabs` is off.
 */
export function WorkspaceWindow({ tabs = true }: { tabs?: boolean }) {
  const windows = useAppWindows();
  const open = workspaceWindowOf(windows.open);
  const shown = useShownWindow(open);
  if (shown === undefined) {
    return null;
  }
  const { workspaceId, panel } = shown;

  function onOpenChange(isOpen: boolean): void {
    if (!isOpen) {
      windows.close();
    }
  }

  const floatingWindow = (
    <FloatingWindow
      open={open !== undefined}
      onOpenChange={onOpenChange}
      title={PANEL_TITLES[panel]}
      icon={PANEL_ICONS[panel]}
      tokens={PAGE_BAR_WINDOW_TOKENS}
      // The settings start with the name, which people rarely come to change.
      focusesField={panel !== "settings"}
      toolbar={tabs ? <PanelTabs /> : undefined}
    >
      {tabs ? (
        <TabsContent value={panel}>
          <PanelContent workspaceId={workspaceId} panel={panel} />
        </TabsContent>
      ) : (
        <PanelContent workspaceId={workspaceId} panel={panel} />
      )}
    </FloatingWindow>
  );
  if (!tabs) {
    return floatingWindow;
  }
  return (
    // Rendered in place but empty: the window goes into a portal.
    <Tabs
      className="contents"
      value={panel}
      onValueChange={(value) =>
        windows.show({
          kind: "workspace",
          workspaceId,
          panel: choiceOf(String(value), WORKSPACE_PANELS),
        })
      }
    >
      {floatingWindow}
    </Tabs>
  );
}

function PanelTabs() {
  return (
    <WindowTabs label="Workspace">
      {WORKSPACE_PANELS.map((panel) => (
        <Fragment key={panel}>
          {panel === FIRST_SETTINGS_PANEL && <PageBarDivider />}
          <WindowTab value={panel}>{PANEL_TABS[panel]}</WindowTab>
        </Fragment>
      ))}
    </WindowTabs>
  );
}

function PanelContent({ workspaceId, panel }: { workspaceId: string; panel: WorkspacePanel }) {
  const workspace = useQuery(workspaceQuery(workspaceId));

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (workspace.isPending) {
    return <p className="text-muted-foreground">Loading...</p>;
  }
  return <PanelOf workspace={workspace.data} panel={panel} />;
}

function PanelOf({ workspace, panel }: { workspace: Workspace; panel: WorkspacePanel }) {
  switch (panel) {
    case "members":
      return <MembersPanel workspace={workspace} />;
    case "agents":
      return <AgentsPanel workspace={workspace} />;
    case "levels":
      return <LevelsPanel workspace={workspace} />;
    case "tags":
      return <TagsPanel workspace={workspace} />;
    case "settings":
      return <WorkspaceSettingsPanel workspace={workspace} />;
    case "columns":
      return <NewBoardColumnsPanel workspace={workspace} />;
  }
}
