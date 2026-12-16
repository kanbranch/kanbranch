import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { BotIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AgentsPanel } from "@/agents/agents-panel";
import { workspaceQuery } from "@/api/queries";
import type { WindowTokens } from "@/components/content-area";
import { ErrorMessage } from "@/components/error-message";
import { FloatingWindow } from "@/components/floating-window";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppWindows, type WorkspaceWindowState, workspaceWindowOf } from "@/layout/app-windows";
import { choiceOf } from "@/lib/choice";
import { MembersPanel } from "@/members/members-panel";
import {
  PANEL_TABS,
  PANEL_TITLES,
  WORKSPACE_PANELS,
  type WorkspacePanel,
} from "./workspace-panels";
import { WorkspaceSettingsPanel } from "./workspace-settings-panel";

const WINDOW_TOKENS: WindowTokens = {
  "--win-width": "var(--ws-window-width)",
  "--win-backdrop-dim": "var(--ws-window-dim)",
};

const PANEL_ICONS: Readonly<Record<WorkspacePanel, ReactNode>> = {
  members: <UsersIcon aria-hidden />,
  agents: <BotIcon aria-hidden />,
  settings: <SettingsIcon aria-hidden />,
};

/**
 * The window a workspace's bar opens, showing its members, agents or settings, one at a time.
 * Tabs under its title switch between them too, unless `tabs` is off.
 */
export function WorkspaceWindow({ tabs = true }: { tabs?: boolean }) {
  const windows = useAppWindows();
  const open = workspaceWindowOf(windows.open);
  // Kept while the window closes, so it doesn't blank out.
  const [shown, setShown] = useState<WorkspaceWindowState | undefined>(open);
  if (open !== undefined && open !== shown) {
    setShown(open);
  }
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
      tokens={WINDOW_TOKENS}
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
    <TabsList aria-label="Workspace" className="h-auto gap-1 bg-transparent p-0">
      {WORKSPACE_PANELS.map((panel) => (
        <TabsTrigger
          key={panel}
          value={panel}
          className="h-7 flex-none rounded-[7px] px-2.5 text-[13px] group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-active dark:data-active:border-transparent dark:data-active:bg-active"
        >
          {PANEL_TABS[panel]}
        </TabsTrigger>
      ))}
    </TabsList>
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
    case "settings":
      return <WorkspaceSettingsPanel workspace={workspace} />;
  }
}
