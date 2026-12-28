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
import { sessionQuery } from "@/api/queries";
import { ProblemTypePage } from "@/api-docs/problem-type-page";
import type { AuthMode } from "@/auth/auth-form";
import { CONFIRM_EMAIL_PATH, ConfirmEmailPage } from "@/auth/confirm-email-page";
import { RESET_PASSWORD_PATH } from "@/auth/password-reset-forms";
import { ForgotPasswordPage, ResetPasswordPage } from "@/auth/password-reset-pages";
import { safeRedirect } from "@/auth/redirect";
import { SignInPage } from "@/auth/sign-in-page";
import { BoardPage, type BoardSearchChanges, type BoardViewName } from "@/boards/board-page";
import { HomePage } from "@/home/home-page";
import { AppLayout } from "@/layout/app-layout";
import { WorkspaceBoardsPage } from "@/workspaces/workspace-boards-page";

export interface RouterContext {
  readonly queryClient: QueryClient;
}

/**
 * Search params of the sign-in pages: where to go once signed in, and why signing in through a
 * provider failed, as Better Auth sets it.
 */
interface SignInSearch {
  readonly redirect?: string | undefined;
  readonly error?: string | undefined;
  /** Fills in the email field: where an invitation was sent to. */
  readonly email?: string | undefined;
  /** An invitation's code, from its link, for servers that take only invited people. */
  readonly invitation?: string | undefined;
}

function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  return {
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
    email: typeof search.email === "string" ? search.email : undefined,
    invitation: typeof search.invitation === "string" ? search.invitation : undefined,
  };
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
  const search = (mode === "sign-in" ? signInRoute : signUpRoute).useSearch();
  return <SignInPage mode={mode} {...search} redirect={search.redirect} />;
}

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/forgot-password",
  component: ForgotPasswordPage,
});

/** Search params of the page an emailed reset link leads to, as Better Auth sets them. */
interface ResetPasswordSearch {
  readonly token?: string | undefined;
  readonly error?: string | undefined;
}

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: RESET_PASSWORD_PATH,
  validateSearch: (search: Record<string, unknown>): ResetPasswordSearch => ({
    token: typeof search.token === "string" ? search.token : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: ResetPasswordRoute,
});

function ResetPasswordRoute(): JSX.Element {
  const { token, error } = resetPasswordRoute.useSearch();
  return <ResetPasswordPage token={token} error={error} />;
}

const confirmEmailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: CONFIRM_EMAIL_PATH,
  validateSearch: (search: Record<string, unknown>): ConfirmEmailSearch => ({
    error: typeof search.error === "string" ? search.error : undefined,
    change: typeof search.change === "string" ? search.change : undefined,
    token: typeof search.token === "string" ? search.token : undefined,
    email: typeof search.email === "string" ? search.email : undefined,
  }),
  component: ConfirmEmailRoute,
});

interface ConfirmEmailSearch {
  readonly error?: string | undefined;
  readonly change?: string | undefined;
  /** The link's token and address, where confirming one takes signing in. */
  readonly token?: string | undefined;
  readonly email?: string | undefined;
}

function ConfirmEmailRoute(): JSX.Element {
  return <ConfirmEmailPage {...confirmEmailRoute.useSearch()} />;
}

/** What a problem's `type` means: the API's answers lead here. */
const problemTypeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/problems/$problemType",
  component: ProblemTypeRoute,
});

function ProblemTypeRoute(): JSX.Element {
  const { problemType } = problemTypeRoute.useParams();
  return <ProblemTypePage slug={problemType} />;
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

/** Search params of pages with a search field: what it searches for. */
interface QuerySearch {
  q?: string;
}

function validateQuerySearch(search: Record<string, unknown>): QuerySearch {
  return typeof search.q === "string" && search.q !== "" ? { q: search.q } : {};
}

/** The search params that keep `query`, which a page's search field replaces as it changes. */
function querySearch(query: string): QuerySearch {
  return query === "" ? {} : { q: query };
}

/**
 * Search params of a board's views: what its search field searches for, and which tags' cards
 * its filter keeps and hides.
 */
interface BoardSearch extends QuerySearch {
  /** The names of the tags whose cards it shows, between commas, e.g. "bug,UI". */
  tags?: string;
  /** The names of the tags whose cards it leaves out. */
  withoutTags?: string;
}

function validateBoardSearch(search: Record<string, unknown>): BoardSearch {
  const textOf = (value: unknown) => (typeof value === "string" && value !== "" ? value : "");
  return boardSearch(textOf(search.q), textOf(search.tags), textOf(search.withoutTags));
}

/** The search params with these values, leaving out empty ones. */
function boardSearch(query: string, tags: string, withoutTags: string): BoardSearch {
  return {
    ...querySearch(query),
    ...(tags !== "" && { tags }),
    ...(withoutTags !== "" && { withoutTags }),
  };
}

/** `search` with `changes`, leaving out what they empty. */
function changedBoardSearch(search: BoardSearch, changes: BoardSearchChanges): BoardSearch {
  return boardSearch(
    changes.query ?? search.q ?? "",
    changes.tags ?? search.tags ?? "",
    changes.withoutTags ?? search.withoutTags ?? "",
  );
}

const homeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/",
  validateSearch: validateQuerySearch,
  staticData: { dots: false },
  component: HomeRoute,
});

function HomeRoute(): JSX.Element {
  const { q } = homeRoute.useSearch();
  const navigate = homeRoute.useNavigate();
  return (
    <HomePage
      query={q ?? ""}
      onQueryChange={(query) => void navigate({ search: querySearch(query), replace: true })}
    />
  );
}

const boardRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/boards/$boardId",
  validateSearch: validateBoardSearch,
  staticData: { dots: false, boardView: "kanban" },
  component: BoardRoute,
});

function BoardRoute(): JSX.Element {
  const { boardId } = boardRoute.useParams();
  const { q, tags, withoutTags } = boardRoute.useSearch();
  const navigate = boardRoute.useNavigate();
  return (
    <BoardPage
      boardId={boardId}
      view="kanban"
      query={q ?? ""}
      tagFilter={{ tags: tags ?? "", withoutTags: withoutTags ?? "" }}
      onSearchChange={(changes) =>
        void navigate({ search: (search) => changedBoardSearch(search, changes), replace: true })
      }
    />
  );
}

const boardTreeRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/boards/$boardId/tree",
  validateSearch: validateBoardSearch,
  staticData: { boardView: "tree" },
  component: BoardTreeRoute,
});

function BoardTreeRoute(): JSX.Element {
  const { boardId } = boardTreeRoute.useParams();
  const { q, tags, withoutTags } = boardTreeRoute.useSearch();
  const navigate = boardTreeRoute.useNavigate();
  return (
    <BoardPage
      boardId={boardId}
      view="tree"
      query={q ?? ""}
      tagFilter={{ tags: tags ?? "", withoutTags: withoutTags ?? "" }}
      onSearchChange={(changes) =>
        void navigate({ search: (search) => changedBoardSearch(search, changes), replace: true })
      }
    />
  );
}

const workspaceBoardsRoute = createRoute({
  getParentRoute: () => signedInRoute,
  path: "/workspaces/$workspaceId",
  validateSearch: validateQuerySearch,
  staticData: { dots: false },
  component: WorkspaceBoardsRoute,
});

function WorkspaceBoardsRoute(): JSX.Element {
  const { workspaceId } = workspaceBoardsRoute.useParams();
  const { q } = workspaceBoardsRoute.useSearch();
  const navigate = workspaceBoardsRoute.useNavigate();
  return (
    <WorkspaceBoardsPage
      workspaceId={workspaceId}
      query={q ?? ""}
      onQueryChange={(query) => void navigate({ search: querySearch(query), replace: true })}
    />
  );
}

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  confirmEmailRoute,
  problemTypeRoute,
  signedInRoute.addChildren([homeRoute, boardRoute, boardTreeRoute, workspaceBoardsRoute]),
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
    /** The view of a board the page shows, if any. */
    boardView?: BoardViewName;
  }
}
