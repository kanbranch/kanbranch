import type { Card, Column, Tag } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { HistoryIcon, SettingsIcon } from "lucide-react";
import { lazy, Suspense, useMemo } from "react";
import { boardQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON, PageBar, PageBarBadge, PageBarDivider } from "@/components/page-bar";
import { SearchToggle } from "@/components/search-toggle";
import {
  type AppWindow,
  boardHistoryWindowOf,
  boardSettingsWindowOf,
  useAppWindows,
} from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { usePreferencesLoaded } from "@/preferences/use-preference";
import { useHiddenCardLook } from "@/settings/tree-hidden-cards";
import { TagFilterMenu } from "@/tags/tag-filter-menu";
import { type TagFilterParams, tagFilterOf, tagFilterParams } from "@/tags/tags";
import { WorkspacePath } from "@/workspaces/workspace-path";
import { BoardViewSwitch } from "./board-view-switch";
import { type CardActions, CardActionsProvider } from "./card-actions";
import { ColumnFilterMenu } from "./column-filter-menu";
import { type HiddenColumns, NO_HIDDEN_COLUMNS } from "./hidden-columns";
import { KanbanView } from "./kanban-view";
import { SearchMarksProvider, useBoardSearch } from "./search-marks";
import { useBoardUndo } from "./use-board-undo";
import { useHiddenColumns } from "./use-hidden-columns";

// React Flow and ELK only download when someone opens a tree.
const TreeView = lazy(() => import("./tree-view").then(({ TreeView }) => ({ default: TreeView })));

/** The ways a board can be shown. */
export type BoardViewName = "kanban" | "tree";

/** A change to what a board's page searches for, or to the names of the tags it keeps or hides. */
export interface BoardSearchChanges extends Partial<TagFilterParams> {
  readonly query?: string;
}

const NO_CARDS: readonly Card[] = [];
const NO_COLUMNS: readonly Column[] = [];
const NO_TAGS: readonly Tag[] = [];

/**
 * A board in one of its views, under a bar with its path, a search of its cards, a filter by
 * tags, its views and its settings, and in the tree, the columns it hides. The search's `query`
 * and the names of the tags the filter keeps and hides, `tagFilter` (e.g. "bug,UI"), live in the
 * URL, which `onSearchChange` updates; the hidden columns on the viewer's account.
 */
export function BoardPage({
  boardId,
  view,
  query,
  tagFilter,
  onSearchChange,
}: {
  boardId: string;
  view: BoardViewName;
  query: string;
  tagFilter: TagFilterParams;
  onSearchChange: (changes: BoardSearchChanges) => void;
}) {
  const board = useQuery(boardQuery(boardId));
  const tags = board.data?.tags ?? NO_TAGS;
  const { tags: keptNames, withoutTags: hiddenNames } = tagFilter;
  const filter = useMemo(
    () => tagFilterOf(tags, { tags: keptNames, withoutTags: hiddenNames }),
    [tags, keptNames, hiddenNames],
  );
  const [hiddenColumnIds, setHiddenColumnIds] = useHiddenColumns(
    boardId,
    board.data?.columns ?? NO_COLUMNS,
  );
  const [hiddenLook] = useHiddenCardLook();
  const hidden = useMemo<HiddenColumns>(
    () => (view === "tree" ? { ids: hiddenColumnIds, look: hiddenLook } : NO_HIDDEN_COLUMNS),
    [view, hiddenColumnIds, hiddenLook],
  );
  const search = useBoardSearch(board.data?.cards ?? NO_CARDS, query, filter, hidden);
  const workspaces = useQuery(workspacesQuery());
  useBoardUndo(boardId);
  const windows = useAppWindows();
  const showingSettings = boardSettingsWindowOf(windows.open)?.boardId === boardId;
  const showingHistory = boardHistoryWindowOf(windows.open)?.boardId === boardId;
  const { show } = windows;
  // The kanban's column widths come with them.
  const preferencesLoaded = usePreferencesLoaded();
  const cardActions = useMemo<CardActions>(
    () => ({ editCard: (cardId) => show({ kind: "card", boardId, cardId }) }),
    [show, boardId],
  );

  if (board.isPending || !preferencesLoaded) {
    return <p className="p-6 text-muted-foreground">Loading board...</p>;
  }
  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  const workspace = workspaces.data?.items.find(({ id }) => id === board.data.workspaceId);

  function toggle(window: AppWindow, showing: boolean): void {
    if (showing) {
      windows.close();
    } else {
      windows.show(window);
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
            onQueryChange={(typed) => onSearchChange({ query: typed })}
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
          <TagFilterMenu
            tags={tags}
            filter={filter}
            onFilterChange={(changed) => onSearchChange(tagFilterParams(tags, changed))}
          />
          {view === "tree" && (
            <ColumnFilterMenu
              columns={board.data.columns}
              hidden={hiddenColumnIds}
              look={hiddenLook}
              onHiddenChange={setHiddenColumnIds}
            />
          )}
          <IconButton
            label="Board history"
            variant="ghost"
            aria-pressed={showingHistory}
            className={cn(PAGE_BAR_BUTTON, "size-8")}
            onClick={() => toggle({ kind: "board-history", boardId }, showingHistory)}
          >
            <HistoryIcon aria-hidden />
          </IconButton>
          <BoardViewSwitch boardId={boardId} />
          <PageBarDivider />
          <IconButton
            label="Board settings"
            variant="ghost"
            aria-pressed={showingSettings}
            className={cn(PAGE_BAR_BUTTON, "size-8")}
            onClick={() => toggle({ kind: "board-settings", boardId }, showingSettings)}
          >
            <SettingsIcon aria-hidden />
          </IconButton>
        </div>
      </PageBar>
      <CardActionsProvider actions={cardActions}>
        <SearchMarksProvider marks={search.marks}>
          {view === "kanban" ? (
            <KanbanView
              board={board.data}
              tagFilter={filter}
              onEditColumn={(columnId) => show({ kind: "column", boardId, columnId })}
            />
          ) : (
            <Suspense fallback={<p className="p-6 text-muted-foreground">Loading the tree...</p>}>
              <TreeView board={board.data} tagFilter={filter} hidden={hidden} />
            </Suspense>
          )}
        </SearchMarksProvider>
      </CardActionsProvider>
    </div>
  );
}
