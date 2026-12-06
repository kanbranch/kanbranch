import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import type { Workspace } from "@/api/types";
import { AccountMenu } from "@/auth/account-menu";
import { ErrorMessage } from "@/components/error-message";

/** The signed-in user's workspaces with links to their boards. */
export function HomePage() {
  const workspaces = useQuery(workspacesQuery());

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-semibold text-2xl">KanBranch</h1>
        <AccountMenu />
      </header>
      {workspaces.isPending && <p className="text-muted-foreground">Loading workspaces...</p>}
      {workspaces.isError && (
        <ErrorMessage title="Could not load workspaces." error={workspaces.error} />
      )}
      {workspaces.isSuccess && workspaces.data.items.length === 0 && (
        <p className="text-muted-foreground">No workspaces yet.</p>
      )}
      {workspaces.data?.items.map((workspace) => (
        <WorkspaceBoards key={workspace.id} workspace={workspace} />
      ))}
    </main>
  );
}

function WorkspaceBoards({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const headingId = `workspace-${workspace.id}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <h2 id={headingId} className="font-medium text-muted-foreground text-sm">
        {workspace.name}
      </h2>
      {boards.isError && <ErrorMessage title="Could not load boards." error={boards.error} />}
      {boards.isSuccess && boards.data.items.length === 0 && (
        <p className="text-muted-foreground text-sm">No boards yet.</p>
      )}
      <ul className="flex flex-col gap-1">
        {boards.data?.items.map((board) => (
          <li key={board.id}>
            <Link
              to="/boards/$boardId"
              params={{ boardId: board.id }}
              className="block rounded-lg px-3 py-2 hover:bg-muted"
            >
              {board.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
