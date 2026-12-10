import type { Workspace } from "@kanbranch/api-client";
import { Link } from "@tanstack/react-router";
import { AccountMenu } from "@/auth/account-menu";

const tabClass = "rounded-md px-2 py-1 text-muted-foreground text-sm hover:text-foreground";
const activeTabClass = "bg-muted font-medium text-foreground";

/** Header of a workspace's own pages, with links between them. */
export function WorkspaceHeader({ workspace }: { workspace: Workspace }) {
  const params = { workspaceId: workspace.id };

  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2">
      <Link to="/" className="text-muted-foreground text-sm hover:text-foreground">
        Boards
      </Link>
      <span className="min-w-0 font-semibold wrap-anywhere">{workspace.name}</span>
      <nav aria-label={`${workspace.name} settings`} className="flex gap-1">
        <Link
          to="/workspaces/$workspaceId/members"
          params={params}
          className={tabClass}
          activeProps={{ className: activeTabClass }}
        >
          Members
        </Link>
        <Link
          to="/workspaces/$workspaceId/agents"
          params={params}
          className={tabClass}
          activeProps={{ className: activeTabClass }}
        >
          Agents
        </Link>
        <Link
          to="/workspaces/$workspaceId/settings"
          params={params}
          className={tabClass}
          activeProps={{ className: activeTabClass }}
        >
          Settings
        </Link>
      </nav>
      <div className="ml-auto">
        <AccountMenu />
      </div>
    </header>
  );
}
