import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { KanbanIcon, NetworkIcon, SettingsIcon } from "lucide-react";
import { lazy, type ReactNode, Suspense, useMemo, useState } from "react";
import { boardQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON, PageBar, PageBarBadge, PageBarDivider } from "@/components/page-bar";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { WorkspacePath } from "@/workspaces/workspace-path";
import { BoardSettingsSheet } from "./board-settings-sheet";
import { type CardActions, CardActionsProvider } from "./card-actions";
import { CardDialog } from "./card-dialog";
import { KanbanView } from "./kanban-view";
import { useBoardEvents } from "./use-board-events";

// React Flow and ELK only download when someone opens a tree.
const TreeView = lazy(() => import("./tree-view").then(({ TreeView }) => ({ default: TreeView })));

/** The ways a board can be shown. */
export type BoardViewName = "kanban" | "tree";

const VIEW_LINK_CLASS = cn(buttonVariants({ variant: "ghost" }), PAGE_BAR_BUTTON, "gap-1.5 px-2.5");

export function BoardPage({ boardId, view }: { boardId: string; view: BoardViewName }) {
  const board = useQuery(boardQuery(boardId));
  const workspaces = useQuery(workspacesQuery());
  useBoardEvents(boardId);
  const [editedCardId, setEditedCardId] = useState<string | undefined>(undefined);
  const [showingSettings, setShowingSettings] = useState(false);
  const cardActions = useMemo<CardActions>(() => ({ editCard: setEditedCardId }), []);

  if (board.isPending) {
    return <p className="p-6 text-muted-foreground">Loading board...</p>;
  }
  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  const workspace = workspaces.data?.items.find(({ id }) => id === board.data.workspaceId);

  return (
    <div className="flex h-below-bar flex-col">
      <PageBar
        fullWidth
        title={
          <>
            {workspace !== undefined && <PageBarBadge name={workspace.name} />}
            <WorkspacePath workspace={workspace}>
              <h1 className="min-w-0 font-bold wrap-anywhere">{board.data.name}</h1>
            </WorkspacePath>
          </>
        }
      >
        <div className="flex items-center gap-1">
          <nav aria-label="Board views" className="flex items-center gap-1">
            <Link
              to="/boards/$boardId"
              params={{ boardId }}
              activeOptions={{ exact: true }}
              className={VIEW_LINK_CLASS}
            >
              <ViewLabel icon={<KanbanIcon aria-hidden />}>Kanban</ViewLabel>
            </Link>
            <Link to="/boards/$boardId/tree" params={{ boardId }} className={VIEW_LINK_CLASS}>
              <ViewLabel icon={<NetworkIcon aria-hidden />}>Tree</ViewLabel>
            </Link>
          </nav>
          <PageBarDivider />
          <IconButton
            label="Board settings"
            variant="ghost"
            aria-pressed={showingSettings}
            className={cn(PAGE_BAR_BUTTON, "size-8")}
            onClick={() => setShowingSettings(true)}
          >
            <SettingsIcon aria-hidden />
          </IconButton>
        </div>
      </PageBar>
      <CardActionsProvider actions={cardActions}>
        {view === "kanban" ? (
          <KanbanView board={board.data} />
        ) : (
          <Suspense fallback={<p className="p-6 text-muted-foreground">Loading the tree...</p>}>
            <TreeView board={board.data} />
          </Suspense>
        )}
      </CardActionsProvider>
      <CardDialog
        board={board.data}
        cardId={editedCardId}
        onClose={() => setEditedCardId(undefined)}
      />
      <BoardSettingsSheet
        board={board.data}
        open={showingSettings}
        onClose={() => setShowingSettings(false)}
      />
    </div>
  );
}

/** A view's icon and name, which narrow bars keep for screen readers only. */
function ViewLabel({ icon, children }: { icon: ReactNode; children: string }) {
  return (
    <>
      {icon}
      <span className="sr-only @md/bar:not-sr-only">{children}</span>
    </>
  );
}
