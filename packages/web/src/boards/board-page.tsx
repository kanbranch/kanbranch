import { useQuery } from "@tanstack/react-query";
import { SettingsIcon } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { boardQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON, PageBar, PageBarBadge, PageBarDivider } from "@/components/page-bar";
import { boardSettingsWindowOf, useAppWindows } from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { WorkspacePath } from "@/workspaces/workspace-path";
import { BoardViewSwitch } from "./board-view-switch";
import { type CardActions, CardActionsProvider } from "./card-actions";
import { CardDialog } from "./card-dialog";
import { KanbanView } from "./kanban-view";
import { useBoardEvents } from "./use-board-events";

// React Flow and ELK only download when someone opens a tree.
const TreeView = lazy(() => import("./tree-view").then(({ TreeView }) => ({ default: TreeView })));

/** The ways a board can be shown. */
export type BoardViewName = "kanban" | "tree";

export function BoardPage({ boardId, view }: { boardId: string; view: BoardViewName }) {
  const board = useQuery(boardQuery(boardId));
  const workspaces = useQuery(workspacesQuery());
  useBoardEvents(boardId);
  const [editedCardId, setEditedCardId] = useState<string | undefined>(undefined);
  const windows = useAppWindows();
  const showingSettings = boardSettingsWindowOf(windows.open)?.boardId === boardId;
  const cardActions = useMemo<CardActions>(() => ({ editCard: setEditedCardId }), []);

  if (board.isPending) {
    return <p className="p-6 text-muted-foreground">Loading board...</p>;
  }
  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  const workspace = workspaces.data?.items.find(({ id }) => id === board.data.workspaceId);

  function toggleSettings(): void {
    if (showingSettings) {
      windows.close();
    } else {
      windows.show({ kind: "board-settings", boardId });
    }
  }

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
          <BoardViewSwitch boardId={boardId} />
          <PageBarDivider />
          <IconButton
            label="Board settings"
            variant="ghost"
            aria-pressed={showingSettings}
            className={cn(PAGE_BAR_BUTTON, "size-8")}
            onClick={toggleSettings}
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
    </div>
  );
}
