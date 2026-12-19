import type { Card } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { SettingsIcon } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { boardQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON, PageBar, PageBarBadge, PageBarDivider } from "@/components/page-bar";
import { SearchToggle } from "@/components/search-toggle";
import { boardSettingsWindowOf, useAppWindows } from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { WorkspacePath } from "@/workspaces/workspace-path";
import { BoardViewSwitch } from "./board-view-switch";
import { type CardActions, CardActionsProvider } from "./card-actions";
import { KanbanView } from "./kanban-view";
import { SearchMarksProvider, useBoardSearch } from "./search-marks";
import { useBoardEvents } from "./use-board-events";

// React Flow and ELK only download when someone opens a tree.
const TreeView = lazy(() => import("./tree-view").then(({ TreeView }) => ({ default: TreeView })));

/** The ways a board can be shown. */
export type BoardViewName = "kanban" | "tree";

const NO_CARDS: readonly Card[] = [];

/**
 * A board in one of its views, under a bar with its path, a search of its cards, its views and
 * its settings. The search's `query` lives in the URL, which `onQueryChange` updates.
 */
export function BoardPage({
  boardId,
  view,
  query,
  onQueryChange,
}: {
  boardId: string;
  view: BoardViewName;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const board = useQuery(boardQuery(boardId));
  const search = useBoardSearch(board.data?.cards ?? NO_CARDS, query);
  const workspaces = useQuery(workspacesQuery());
  useBoardEvents(boardId);
  const windows = useAppWindows();
  const showingSettings = boardSettingsWindowOf(windows.open)?.boardId === boardId;
  const { show } = windows;
  const cardActions = useMemo<CardActions>(
    () => ({ editCard: (cardId) => show({ kind: "card", boardId, cardId }) }),
    [show, boardId],
  );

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
        <div className="flex min-w-0 items-center gap-1">
          <SearchToggle
            label="Search cards"
            query={query}
            onQueryChange={onQueryChange}
            steps={
              search.searching
                ? {
                    status: search.status,
                    canStep: search.matchCount > 0,
                    onStep: search.step,
                  }
                : undefined
            }
            shortcut
            variant="bar"
          />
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
        <SearchMarksProvider marks={search.marks}>
          {view === "kanban" ? (
            <KanbanView board={board.data} />
          ) : (
            <Suspense fallback={<p className="p-6 text-muted-foreground">Loading the tree...</p>}>
              <TreeView board={board.data} />
            </Suspense>
          )}
        </SearchMarksProvider>
      </CardActionsProvider>
    </div>
  );
}
