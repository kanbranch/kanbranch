import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { useListArrangement } from "@/components/arranged-list";
import { NameInitial } from "@/components/name-initial";
import { Collapsible } from "@/components/ui/collapsible";
import { WORKSPACE_LIST_KEYS } from "@/home/workspace-list";
import { cn } from "@/lib/utils";
import { usePreference } from "@/preferences/use-preference";
import { boardListKeys } from "@/workspaces/board-list";
import { useAppWindows } from "./app-windows";
import { SidebarItem } from "./sidebar-item";
import { SidebarSlide } from "./sidebar-slide";
import { useSidebar } from "./sidebar-state";

/**
 * The viewer's workspaces with their boards, and a way to make another workspace, arranged as on
 * the home page and the workspaces' pages. The viewer can hide each workspace's boards. In the
 * rail, each workspace is its initial, and its boards are left out.
 */
export function WorkspaceNav() {
  const workspaces = useQuery(workspacesQuery());
  const arrangement = useListArrangement(workspaces.data?.items ?? [], WORKSPACE_LIST_KEYS);
  const { collapsed } = useSidebar();

  return (
    <nav
      aria-label="Workspaces"
      className="mt-2.5 flex flex-col gap-0.5 group-data-collapsed/sidebar:mt-0 group-data-collapsed/sidebar:gap-2"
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
  const open = windows.open === "new-workspace";

  return (
    <SidebarItem
      icon={<PlusIcon aria-hidden />}
      label="New workspace"
      className="text-muted-foreground"
      active={open}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={() => windows.show("new-workspace")}
    />
  );
}

function WorkspaceItem({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const { collapsed } = useSidebar();
  const open = useParams({ strict: false });
  const items = useListArrangement(boards.data?.items ?? [], boardListKeys(workspace.id)).arranged;
  const [hidesBoards, setHidesBoards] = useHidesBoards(workspace.id);
  const holdsOpenBoard = items.some((board) => board.id === open.boardId);
  const listsBoards = !collapsed && items.length > 0;

  return (
    <Collapsible className="flex flex-col" open={!hidesBoards}>
      <div className="group/workspace relative">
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
          // While its boards don't show, the workspace shows where the viewer is.
          active={
            workspace.id === open.workspaceId || ((collapsed || hidesBoards) && holdsOpenBoard)
          }
          // Stays lit while the pointer is on the button over it, and leaves it room.
          className={cn(listsBoards && "pr-8 not-data-active:group-hover/workspace:bg-accent")}
          render={<Link to="/workspaces/$workspaceId" params={{ workspaceId: workspace.id }} />}
        />
        {listsBoards && (
          <BoardsToggle
            workspaceName={workspace.name}
            hidden={hidesBoards}
            onChange={setHidesBoards}
          />
        )}
      </div>
      {!collapsed && boards.isError && <LoadFailure>Could not load boards.</LoadFailure>}
      {listsBoards && (
        <SidebarSlide>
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
        </SidebarSlide>
      )}
    </Collapsible>
  );
}

/** Whether the viewer hides a workspace's boards in the sidebar, which their account keeps. */
function useHidesBoards(workspaceId: string): [boolean, (hides: boolean) => void] {
  return usePreference(
    { owner: { kind: "workspace", workspaceId }, name: "sidebar-hides-boards" },
    (stored) => stored === "true",
    String,
  );
}

/**
 * Hides or shows a workspace's boards, from the end of its row. It shows while the row is pointed
 * at, or itself focused, and always on touch screens and while the boards are hidden.
 */
function BoardsToggle({
  workspaceName,
  hidden,
  onChange,
}: {
  workspaceName: string;
  hidden: boolean;
  onChange: (hidden: boolean) => void;
}) {
  const label = `${hidden ? "Show" : "Hide"} the boards of ${workspaceName}`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "absolute top-1 right-1 grid size-6 place-items-center rounded-md text-muted-foreground outline-none ring-ring hover:text-foreground focus-visible:ring-2 [&>svg]:size-4",
        !hidden &&
          "opacity-0 focus-visible:opacity-100 group-hover/workspace:opacity-100 pointer-coarse:opacity-100",
      )}
      onClick={() => onChange(!hidden)}
    >
      <ChevronRightIcon
        aria-hidden
        className={cn(
          "transition-transform duration-100 motion-reduce:transition-none",
          !hidden && "rotate-90",
        )}
      />
    </button>
  );
}

function LoadFailure({ children }: { children: string }) {
  const { collapsed } = useSidebar();
  return collapsed ? null : <p className="px-2 py-1 text-destructive text-xs">{children}</p>;
}
