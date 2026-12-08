import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BotIcon, SettingsIcon, UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { AccountMenu } from "@/auth/account-menu";
import { useCreateBoard } from "@/boards/use-board-edits";
import { ErrorMessage } from "@/components/error-message";
import { NameForm } from "@/components/name-form";
import { useCreateWorkspace } from "@/workspaces/use-workspace-edits";

const WORKSPACE_LINK_CLASS =
  "flex items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground";

/** The signed-in user's workspaces with their boards, and making new ones. */
export function HomePage() {
  const workspaces = useQuery(workspacesQuery());

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 p-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="font-semibold text-2xl">KanBranch</h1>
        <AccountMenu />
      </header>
      {workspaces.isPending && <p className="text-muted-foreground">Loading workspaces...</p>}
      {workspaces.isError && (
        <ErrorMessage title="Could not load workspaces." error={workspaces.error} />
      )}
      {workspaces.data?.items.map((workspace) => (
        <WorkspaceBoards key={workspace.id} workspace={workspace} />
      ))}
      {workspaces.isSuccess && <CreateWorkspace firstOne={workspaces.data.items.length === 0} />}
    </main>
  );
}

function CreateWorkspace({ firstOne }: { firstOne: boolean }) {
  const createWorkspace = useCreateWorkspace();

  return (
    <section aria-labelledby="new-workspace" className="flex flex-col gap-2">
      <h2 id="new-workspace" className="font-medium text-muted-foreground text-sm">
        New workspace
      </h2>
      {firstOne && (
        <p className="text-sm">
          A workspace holds boards, and the people and agents who work on them. Start with one.
        </p>
      )}
      <NameForm
        label="Workspace name"
        hideLabel
        placeholder="e.g. Acme"
        submitLabel="Create workspace"
        pendingLabel="Creating..."
        onSubmit={async (name) => {
          await createWorkspace.mutateAsync(name);
          toast.success(`Created ${name}.`);
        }}
      />
    </section>
  );
}

function WorkspaceBoards({ workspace }: { workspace: Workspace }) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const createBoard = useCreateBoard(workspace.id);
  const navigate = useNavigate();
  const headingId = `workspace-${workspace.id}`;
  const params = { workspaceId: workspace.id };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="font-medium text-muted-foreground text-sm">
          {workspace.name}
        </h2>
        <div className="flex items-center gap-4">
          <Link
            to="/workspaces/$workspaceId/members"
            params={params}
            aria-label={`Members of ${workspace.name}`}
            className={WORKSPACE_LINK_CLASS}
          >
            <UsersIcon className="size-4" aria-hidden />
            Members
          </Link>
          <Link
            to="/workspaces/$workspaceId/agents"
            params={params}
            aria-label={`Agents of ${workspace.name}`}
            className={WORKSPACE_LINK_CLASS}
          >
            <BotIcon className="size-4" aria-hidden />
            Agents
          </Link>
          <Link
            to="/workspaces/$workspaceId/settings"
            params={params}
            aria-label={`Settings of ${workspace.name}`}
            className={WORKSPACE_LINK_CLASS}
          >
            <SettingsIcon className="size-4" aria-hidden />
            Settings
          </Link>
        </div>
      </div>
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
      <NameForm
        label={`New board in ${workspace.name}`}
        hideLabel
        placeholder="New board"
        submitLabel="Create board"
        pendingLabel="Creating..."
        onSubmit={async (name) => {
          const board = await createBoard.mutateAsync(name);
          await navigate({ to: "/boards/$boardId", params: { boardId: board.id } });
        }}
      />
    </section>
  );
}
