import type { Workspace } from "@kanbranch/api-client";
import { Link, useNavigate } from "@tanstack/react-router";
import { BotIcon, EllipsisIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { ClosePageButton } from "@/components/close-page-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WorkspacePath } from "./workspace-path";

/**
 * Header of a workspace's own pages, with a menu of those beside its boards. These show the path
 * to them and, below the header, an X, also bound to Escape, that goes back to the boards.
 */
export function WorkspaceHeader({
  workspace,
  page,
}: {
  workspace: Workspace;
  /** The page's name, e.g. "Members". Left out on the boards, where a workspace opens. */
  page?: string;
}) {
  const params = { workspaceId: workspace.id };
  const navigate = useNavigate();

  return (
    <div className="relative">
      <header className="flex items-center gap-3 border-b px-4 py-2">
        {page === undefined ? (
          <span className="min-w-0 font-semibold text-lg wrap-anywhere">{workspace.name}</span>
        ) : (
          <WorkspacePath workspace={workspace}>
            <span className="font-semibold">{page}</span>
          </WorkspacePath>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="ml-auto"
                aria-label={`More of ${workspace.name}`}
              />
            }
          >
            <EllipsisIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuItem
              render={<Link to="/workspaces/$workspaceId/members" params={params} />}
            >
              <UsersIcon aria-hidden />
              Members
            </DropdownMenuItem>
            <DropdownMenuItem
              render={<Link to="/workspaces/$workspaceId/agents" params={params} />}
            >
              <BotIcon aria-hidden />
              Agents
            </DropdownMenuItem>
            <DropdownMenuItem
              render={<Link to="/workspaces/$workspaceId/settings" params={params} />}
            >
              <SettingsIcon aria-hidden />
              Settings
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {page !== undefined && (
        // Beside the page's content where there is room, above it on narrower screens.
        <div className="px-4 pt-2 lg:absolute lg:top-full lg:left-0">
          <ClosePageButton
            label="Back to boards"
            onClose={() => void navigate({ to: "/workspaces/$workspaceId", params })}
          />
        </div>
      )}
    </div>
  );
}
