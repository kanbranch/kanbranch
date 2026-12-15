import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { errorMessage } from "@/api/client";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { NameInitial } from "@/components/name-initial";
import { buttonVariants } from "@/components/ui/button";

/** Every workspace of the viewer, each with its boards. */
export function HomePage() {
  const workspaces = useQuery(workspacesQuery());

  if (workspaces.isError) {
    return <ErrorMessage title="Could not load your workspaces." error={workspaces.error} />;
  }
  if (workspaces.isPending) {
    return <p className="p-6 text-muted-foreground">Loading workspaces...</p>;
  }
  const { items } = workspaces.data;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-semibold text-2xl">Workspaces</h1>
        <Link to="/workspaces/new" className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" aria-hidden />
          New workspace
        </Link>
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          A workspace holds boards, and the people and agents who work on them. Start with one.
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
          {items.map((workspace) => (
            <WorkspaceCard key={workspace.id} workspace={workspace} />
          ))}
        </ul>
      )}
    </main>
  );
}

function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));

  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
      <Link
        to="/workspaces/$workspaceId"
        params={{ workspaceId: workspace.id }}
        className="flex items-center gap-2 rounded-lg p-1 font-medium hover:bg-muted"
      >
        <NameInitial name={workspace.name} className="border" />
        <span className="min-w-0 wrap-anywhere">{workspace.name}</span>
      </Link>
      {boards.isError && (
        <p role="alert" className="px-2 text-destructive text-sm">
          {errorMessage(boards.error)}
        </p>
      )}
      {boards.data?.items.length === 0 && (
        <p className="px-2 py-1 text-muted-foreground text-sm">No boards yet.</p>
      )}
      <ul className="flex flex-col">
        {boards.data?.items.map((board) => (
          <li key={board.id}>
            <Link
              to="/boards/$boardId"
              params={{ boardId: board.id }}
              className="block rounded-lg px-2 py-1 text-sm wrap-anywhere hover:bg-muted"
            >
              {board.name}
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
