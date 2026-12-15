import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { workspaceBoardsQuery, workspaceQuery } from "@/api/queries";
import { useCreateBoard } from "@/boards/use-board-edits";
import { ErrorMessage } from "@/components/error-message";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { useReturnFocus } from "@/components/use-return-focus";
import { WorkspaceHeader } from "./workspace-header";

/** A workspace's boards, and making new ones. */
export function WorkspaceBoardsPage({ workspaceId }: { workspaceId: string }) {
  const workspace = useQuery(workspaceQuery(workspaceId));
  const boards = useQuery(workspaceBoardsQuery(workspaceId));

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (boards.isError) {
    return <ErrorMessage title="Could not load the boards." error={boards.error} />;
  }
  if (workspace.isPending || boards.isPending) {
    return <p className="p-6 text-muted-foreground">Loading boards...</p>;
  }
  return (
    <div className="flex flex-col">
      <WorkspaceHeader workspace={workspace.data} />
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
        <BoardsHeading key={workspaceId} workspaceId={workspaceId} />
        {boards.data.items.length === 0 ? (
          <p className="text-muted-foreground text-sm">No boards yet.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border bg-card">
            {boards.data.items.map((board) => (
              <li key={board.id}>
                <Link
                  to="/boards/$boardId"
                  params={{ boardId: board.id }}
                  className="block px-3 py-2 wrap-anywhere hover:bg-muted"
                >
                  {board.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

/** The page's title, with a button that opens a field for naming a new board below it. */
function BoardsHeading({ workspaceId }: { workspaceId: string }) {
  const [adding, setAdding] = useState(false);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const createBoard = useCreateBoard(workspaceId);
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h1 className="font-semibold text-2xl">Boards</h1>
        {!adding && (
          <Button ref={addButton} onClick={() => setAdding(true)}>
            <PlusIcon data-icon="inline-start" aria-hidden />
            New board
          </Button>
        )}
      </div>
      {adding && (
        <NameForm
          label="Board name"
          hideLabel
          placeholder="e.g. Launch plan"
          submitLabel="Create board"
          pendingLabel="Creating..."
          focusOnMount
          onSubmit={async (name) => {
            const board = await createBoard.mutateAsync(name);
            await navigate({ to: "/boards/$boardId", params: { boardId: board.id } });
          }}
          onCancel={() => setAdding(false)}
        />
      )}
    </div>
  );
}
