import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { useListArrangement } from "@/components/arranged-list";
import { NameInitial } from "@/components/name-initial";
import { WORKSPACE_LIST_KEYS } from "@/home/workspace-list";
import { boardListKeys } from "@/workspaces/board-list";
import { useAppWindows } from "./app-windows";
import { SidebarItem } from "./sidebar-item";
import { useSidebar } from "./sidebar-state";

/**
 * The viewer's workspaces with their boards, and a way to make another workspace, arranged as on
 * the home page and the workspaces' pages. In the rail, each workspace is its initial, and its
 * boards are left out.
 */
export function WorkspaceNav() {
  const workspaces = useQuery(workspacesQuery());
  const arrangement = useListArrangement(workspaces.data?.items ?? [], WORKSPACE_LIST_KEYS);
  const { collapsed } = useSidebar();

  return (
    <nav
      aria-label="Workspaces"
      className="mt-2.5 flex flex-col gap-0.5 group-data-collapsed/sidebar:mt-0 group-data-collapsed/sidebar:items-center group-data-collapsed/sidebar:gap-2"
    >
      {!collapsed && (
        <p className="flex h-7 shrink-0 items-center px-2 font-medium text-muted-foreground text-xs">
          Workspaces
        </p>
      )}
      {workspaces.isError && <LoadFailure>Could not load workspaces.</LoadFailure>}
      {arrangement.loaded &&
        arrangement.arranged.map((workspace) => (
          <WorkspaceItem key={workspace.id} workspace={workspace} />
        ))}
      <NewWorkspaceItem />
    </nav>
  );
}

/** Opens the new workspace window. */
function NewWorkspaceItem() {
  const windows = useAppWindows();
  const { closeOverlay } = useSidebar();
  const open = windows.open === "new-workspace";

  return (
    <SidebarItem
      icon={<PlusIcon aria-hidden />}
      label="New workspace"
      className="text-muted-foreground"
      active={open}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => {
        // Over the page, the sidebar would cover the window.
        closeOverlay();
        windows.show("new-workspace");
      }}
    />
  );
}

function WorkspaceItem({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const { collapsed } = useSidebar();
  const open = useParams({ strict: false });
  const items = useListArrangement(boards.data?.items ?? [], boardListKeys(workspace.id)).arranged;
  const holdsOpenBoard = items.some((board) => board.id === open.boardId);

  return (
    <div className="flex flex-col">
      <SidebarItem
        icon={
          <NameInitial
            name={workspace.name}
            className={
              collapsed
                ? "size-7 rounded-md border bg-card font-bold text-[11px] in-data-active:border-transparent in-data-active:bg-transparent"
                : "size-4 font-bold text-[11px]"
            }
          />
        }
        label={workspace.name}
        // In the rail its boards are hidden, so the workspace shows where the viewer is.
        active={workspace.id === open.workspaceId || (collapsed && holdsOpenBoard)}
        render={<Link to="/workspaces/$workspaceId" params={{ workspaceId: workspace.id }} />}
      />
      {!collapsed && boards.isError && <LoadFailure>Could not load boards.</LoadFailure>}
      {!collapsed && items.length > 0 && (
        <ul className="mb-1 ml-[15px] flex flex-col gap-0.5 border-l pl-[9px]">
          {items.map((board) => (
            <li key={board.id}>
              <SidebarItem
                label={board.name}
                active={board.id === open.boardId}
                render={<Link to="/boards/$boardId" params={{ boardId: board.id }} />}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LoadFailure({ children }: { children: string }) {
  const { collapsed } = useSidebar();
  return collapsed ? null : <p className="px-2 py-1 text-destructive text-xs">{children}</p>;
}
