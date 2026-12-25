import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import {
  HouseIcon,
  LayersIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  SquareKanbanIcon,
} from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { sessionQuery, workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { useSignOut } from "@/auth/use-sign-out";
import { useListArrangement } from "@/components/arranged-list";
import { NameInitial } from "@/components/name-initial";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WORKSPACE_LIST_KEYS } from "@/home/workspace-list";
import { cn } from "@/lib/utils";
import { boardListKeys } from "@/workspaces/board-list";
import { useAppWindows } from "./app-windows";

const ITEM =
  "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 font-medium text-[11px] text-muted-foreground outline-none ring-ring focus-visible:ring-2 focus-visible:ring-inset aria-expanded:bg-active aria-expanded:text-foreground data-active:text-foreground [&>svg]:size-5 [&>svg]:shrink-0";

const MENU = "w-64 max-w-[calc(100vw-1rem)]";
/** Tall enough for a finger. */
const MENU_ITEM = "min-h-10 gap-2 px-2";

/**
 * The way around the app on phones, in the sidebar's place: a bar of its glass at the foot of the
 * screen, with home, the workspaces and their boards, and the account. It stays in use above a
 * window's dim; going somewhere from it closes the window, which would cover the new page. Its
 * height is `--foot-bar-height` in `index.css`.
 */
export function AppFootBar() {
  return (
    <nav aria-label="Main" data-slot="foot-bar" className="foot-bar">
      <HomeLink />
      <WorkspacesMenu />
      <AccountMenu />
    </nav>
  );
}

function HomeLink() {
  const atHome = useLocation({ select: ({ pathname }) => pathname === "/" });
  const windows = useAppWindows();

  return (
    <Link
      to="/"
      data-active={atHome ? "" : undefined}
      className={ITEM}
      onClick={() => windows.close()}
    >
      <HouseIcon aria-hidden />
      Home
    </Link>
  );
}

/** A button of the bar that opens a menu above it. */
function FootMenu({
  icon,
  label,
  active = false,
  children,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuTrigger>, "children"> & {
  icon: ReactNode;
  label: string;
  /** Whether the viewer is on one of its pages. */
  active?: boolean;
  /** The menu's items. */
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-active={active ? "" : undefined} className={ITEM} {...props}>
        {icon}
        <span className="max-w-full truncate">{label}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="center" sideOffset={8} className={MENU}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The viewer's workspaces with their boards, as the sidebar has them, and a way to add one. */
function WorkspacesMenu() {
  const workspaces = useQuery(workspacesQuery());
  const arrangement = useListArrangement(workspaces.data?.items ?? [], WORKSPACE_LIST_KEYS);
  const windows = useAppWindows();
  const onItsPages = useParams({
    strict: false,
    select: ({ workspaceId, boardId }) => (workspaceId ?? boardId) !== undefined,
  });

  return (
    <FootMenu icon={<LayersIcon aria-hidden />} label="Workspaces" active={onItsPages}>
      {workspaces.isError && <LoadFailure>Could not load workspaces.</LoadFailure>}
      {arrangement.loaded &&
        arrangement.arranged.map((workspace) => (
          <WorkspaceItems key={workspace.id} workspace={workspace} />
        ))}
      {arrangement.arranged.length > 0 && <DropdownMenuSeparator />}
      <DropdownMenuItem className={MENU_ITEM} onClick={() => windows.show("new-workspace")}>
        <PlusIcon aria-hidden />
        New workspace
      </DropdownMenuItem>
    </FootMenu>
  );
}

function WorkspaceItems({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const items = useListArrangement(boards.data?.items ?? [], boardListKeys(workspace.id)).arranged;
  const open = useParams({ strict: false });
  const windows = useAppWindows();

  return (
    <>
      <DropdownMenuItem
        className={cn(MENU_ITEM, "font-medium", workspace.id === open.workspaceId && "bg-active")}
        render={<Link to="/workspaces/$workspaceId" params={{ workspaceId: workspace.id }} />}
        onClick={() => windows.close()}
      >
        <NameInitial name={workspace.name} className="size-5 font-bold text-[11px]" />
        <span className="truncate">{workspace.name}</span>
      </DropdownMenuItem>
      {boards.isError && <LoadFailure>Could not load boards.</LoadFailure>}
      {items.map((board) => (
        <DropdownMenuItem
          key={board.id}
          className={cn(MENU_ITEM, "pl-6", board.id === open.boardId && "bg-active")}
          render={<Link to="/boards/$boardId" params={{ boardId: board.id }} />}
          onClick={() => windows.close()}
        >
          <SquareKanbanIcon aria-hidden className="text-muted-foreground" />
          <span className="truncate">{board.name}</span>
        </DropdownMenuItem>
      ))}
    </>
  );
}

function LoadFailure({ children }: { children: string }) {
  return <p className="px-2 py-1 text-destructive text-xs">{children}</p>;
}

/** Who is signed in, with their settings and signing out. */
function AccountMenu() {
  const session = useQuery(sessionQuery());
  const windows = useAppWindows();
  const { signOut, pending } = useSignOut();

  if (!session.data) {
    return null;
  }
  const { name } = session.data.user;
  return (
    <FootMenu
      icon={<NameInitial name={name} className="rounded-full bg-primary text-primary-foreground" />}
      label="Account"
    >
      <p className="truncate px-2 py-1.5 text-muted-foreground text-xs">{name}</p>
      <DropdownMenuItem className={MENU_ITEM} onClick={() => windows.show("settings")}>
        <SettingsIcon aria-hidden />
        Settings
      </DropdownMenuItem>
      <DropdownMenuItem className={MENU_ITEM} disabled={pending} onClick={() => void signOut()}>
        <LogOutIcon aria-hidden />
        Sign out
      </DropdownMenuItem>
    </FootMenu>
  );
}
