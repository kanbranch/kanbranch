import type { Workspace } from "@kanbranch/api-client";
import { BotIcon, SettingsIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON, PageBar, PageBarBadge, PageBarDivider } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import { useAppWindows, workspacePanelOf } from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import type { WorkspacePanel } from "./workspace-panels";

/**
 * The top of a workspace's page: its name, and buttons that open its members, agents and settings
 * in the workspace's window, or close it again. It stays in use while the window is open, to
 * switch what it shows.
 */
export function WorkspaceBar({
  workspace,
  memberCount,
  agentCount,
}: {
  workspace: Workspace;
  /** Left out until known. */
  memberCount: number | undefined;
  agentCount: number | undefined;
}) {
  const windows = useAppWindows();
  const open = workspacePanelOf(windows.open, workspace.id);

  function toggle(panel: WorkspacePanel): void {
    if (open === panel) {
      windows.close();
    } else {
      windows.show({ kind: "workspace", workspaceId: workspace.id, panel });
    }
  }

  return (
    <>
      <PageBar
        title={
          <>
            <PageBarBadge name={workspace.name} />
            <h1 className="min-w-0 font-bold text-[15px] leading-5 wrap-anywhere">
              {workspace.name}
            </h1>
          </>
        }
      >
        <nav aria-label="Workspace" className="flex items-center gap-1">
          <PanelButton
            icon={<UsersIcon aria-hidden />}
            label="Members"
            count={memberCount}
            pressed={open === "members"}
            onClick={() => toggle("members")}
          />
          <PanelButton
            icon={<BotIcon aria-hidden />}
            label="Agents"
            count={agentCount}
            pressed={open === "agents"}
            onClick={() => toggle("agents")}
          />
          <PageBarDivider />
          <IconButton
            label="Workspace settings"
            variant="ghost"
            aria-pressed={open === "settings"}
            className={cn(PAGE_BAR_BUTTON, "size-8")}
            onClick={() => toggle("settings")}
          >
            <SettingsIcon aria-hidden />
          </IconButton>
        </nav>
      </PageBar>
      {/* Hides the page as it scrolls past above the bar and beside it. */}
      <div
        aria-hidden
        className="ws-bar-surround fixed top-0 right-0 left-(--content-covered-left) z-10 h-(--content-covered-top)"
      />
    </>
  );
}

/** A button with its label, which narrow bars keep for screen readers only, and a count. */
function PanelButton({
  icon,
  label,
  count,
  pressed,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  count: number | undefined;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      aria-label={count === undefined ? label : `${label}, ${count}`}
      aria-pressed={pressed}
      className={cn(PAGE_BAR_BUTTON, "gap-1.5 px-2.5")}
      onClick={onClick}
    >
      {icon}
      <span className="sr-only @md/bar:not-sr-only">{label}</span>
      {count !== undefined && (
        <span
          aria-hidden
          className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[9px] bg-(--ws-count-fill) px-1.5 text-[11px] text-muted-foreground tabular-nums"
        >
          {count}
        </span>
      )}
    </Button>
  );
}
