import type { Workspace } from "@kanbranch/api-client";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

/** The path to a page in its bar, `workspace / page`. The workspace leads to its boards. */
export function WorkspacePath({
  workspace,
  children,
}: {
  /** Left out until it is known. */
  workspace: Workspace | undefined;
  /** The page's own step. */
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-[15px] leading-5">
      {workspace !== undefined && (
        <>
          <Link
            to="/workspaces/$workspaceId"
            params={{ workspaceId: workspace.id }}
            className="min-w-0 text-muted-foreground wrap-anywhere hover:text-foreground"
          >
            {workspace.name}
          </Link>
          <span aria-hidden className="text-muted-foreground">
            /
          </span>
        </>
      )}
      {children}
    </div>
  );
}
