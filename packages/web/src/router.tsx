import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  type RouterHistory,
  redirect,
} from "@tanstack/react-router";
import type { JSX } from "react";
import { AgentsPage } from "@/agents/agents-page";
import { sessionQuery } from "@/api/queries";
import type { AuthMode } from "@/auth/auth-form";
import { safeRedirect } from "@/auth/redirect";
import { SignInPage } from "@/auth/sign-in-page";
import { BoardPage } from "@/boards/board-page";
import { HomePage } from "@/home/home-page";
import { AppLayout } from "@/layout/app-layout";
import { MembersPage } from "@/members/members-page";
import { WorkspaceBoardsPage } from "@/workspaces/workspace-boards-page";
import { WorkspaceSettingsPage } from "@/workspaces/workspace-settings-page";

export interface RouterContext {
  readonly queryClient: QueryClient;
}

/** Search params of the sign-in pages: where to go once signed in. */
interface SignInSearch {
  readonly redirect?: string | undefined;
}

function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  return { redirect: typeof search.redirect === "string" ? search.redirect : undefined };
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: () => <p className="p-6 text-muted-foreground">Page not found.</p>,
});

/** Sends people who are already signed in on to where they were headed. */
async function skipIfSignedIn({
  context,
  search,
}: {
  context: RouterContext;
  search: SignInSearch;
}): Promise<void> {
  if ((await context.queryClient.ensureQueryData(sessionQuery())) !== null) {
    throw redirect({ href: safeRedirect(search.redirect) });
  }
}

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-in",
  validateSearch: validateSignInSearch,
  beforeLoad: skipIfSignedIn,
  component: () => <SignInRoute mode="sign-in" />,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-up",
  validateSearch: validateSignInSearch,
  beforeLoad: skipIfSignedIn,
  component: () => <SignInRoute mode="sign-up" />,
});

function SignInRoute({ mode }: { mode: AuthMode }): JSX.Element {
  const { redirect } = (mode === "sign-in" ? signInRoute : signUpRoute).useSearch();
  return <SignInPage mode={mode} redirect={redirect} />;
}

/** Every page below needs a session; without one, it sends people to sign in first. */
const signedInRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "signed-in",
  beforeLoad: async ({ context, location }) => {
    if ((await context.queryClient.ensureQueryData(sessionQuery())) === null) {
      throw redirect({ to: "/sign-in", search: { redirect: location.href } });
    }
  },
  component: () => (
    <AppLayout>
      <Outlet />
    </AppLayout>
  ),
});

interface HomeSearch {
  /** What the workspaces are searched for. */
  q?: string;
}

const homeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): HomeSearch =>
    typeof search.q === "string" && search.q !== "" ? { q: search.q } : {},
  staticData: { dots: false },
  component: HomeRoute,
});

function HomeRoute(): JSX.Element {
  const { q } = homeRoute.useSearch();
  const navigate = homeRoute.useNavigate();
  return (
    <HomePage
      query={q ?? ""}
      onQueryChange={(query) =>
        void navigate({ search: query === "" ? {} : { q: query }, replace: true })
      }
    />
  );
}

const boardRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/boards/$boardId",
  staticData: { dots: false },
  component: BoardRoute,
});

function BoardRoute(): JSX.Element {
  const { boardId } = boardRoute.useParams();
  return <BoardPage boardId={boardId} view="kanban" />;
}

const boardTreeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/boards/$boardId/tree",
  component: BoardTreeRoute,
});

function BoardTreeRoute(): JSX.Element {
  const { boardId } = boardTreeRoute.useParams();
  return <BoardPage boardId={boardId} view="tree" />;
}

const workspaceBoardsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/workspaces/$workspaceId",
  component: WorkspaceBoardsRoute,
});

function WorkspaceBoardsRoute(): JSX.Element {
  const { workspaceId } = workspaceBoardsRoute.useParams();
  return <WorkspaceBoardsPage workspaceId={workspaceId} />;
}

const workspaceMembersRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/workspaces/$workspaceId/members",
  component: WorkspaceMembersRoute,
});

function WorkspaceMembersRoute(): JSX.Element {
  const { workspaceId } = workspaceMembersRoute.useParams();
  return <MembersPage workspaceId={workspaceId} />;
}

const workspaceAgentsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/workspaces/$workspaceId/agents",
  component: WorkspaceAgentsRoute,
});

function WorkspaceAgentsRoute(): JSX.Element {
  const { workspaceId } = workspaceAgentsRoute.useParams();
  return <AgentsPage workspaceId={workspaceId} />;
}

const workspaceSettingsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/workspaces/$workspaceId/settings",
  component: WorkspaceSettingsRoute,
});

function WorkspaceSettingsRoute(): JSX.Element {
  const { workspaceId } = workspaceSettingsRoute.useParams();
  return <WorkspaceSettingsPage workspaceId={workspaceId} />;
}

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  signedInRoute.addChildren([
    homeRoute,
    boardRoute,
    boardTreeRoute,
    workspaceBoardsRoute,
    workspaceMembersRoute,
    workspaceAgentsRoute,
    workspaceSettingsRoute,
  ]),
]);

/**
 * The web app's router.
 *
 * @param history Where the location lives. Defaults to the browser's address bar; tests pass
 *   a memory history.
 */
export function createAppRouter(queryClient: QueryClient, history?: RouterHistory) {
  return createRouter({ routeTree, context: { queryClient }, history });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }

  interface StaticDataRouteOption {
    /** False for a page drawn on the plain background, without the grid of dots. */
    dots?: boolean;
  }
}
