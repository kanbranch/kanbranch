import type { BoardSummary } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  workspaceAgentsQuery,
  workspaceBoardsQuery,
  workspaceMembersQuery,
  workspaceQuery,
} from "@/api/queries";
import {
  ARRANGED_ITEM,
  ArrangedList,
  ItemActions,
  type ListStorageKeys,
  useArrangedItem,
  useListArrangement,
} from "@/components/arranged-list";
import { ErrorMessage } from "@/components/error-message";
import { SortMenu, type View, ViewToggle } from "@/components/list-controls";
import { SearchToggle } from "@/components/search-toggle";
import { Button } from "@/components/ui/button";
import { newBoardWindowOf, useAppWindows } from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { boardContentsText, filterBoards } from "./board-list";
import { WorkspaceBar } from "./workspace-bar";
import { WorkspaceDescription } from "./workspace-description";

/** The sort and view are the same in every workspace; the own order and pins are its own. */
function storageKeys(workspaceId: string): ListStorageKeys {
  return {
    sort: "kanbranch-boards-sort",
    view: "kanbranch-boards-view",
    order: `kanbranch-boards-order-${workspaceId}`,
    pinned: `kanbranch-boards-pinned-${workspaceId}`,
  };
}

/**
 * A workspace's page: its bar, which opens its members, agents and settings in a window, over its
 * description and its boards. The boards can be searched by name, with `query` kept in the URL,
 * sorted, pinned and dragged into the viewer's own order, as on the home page, and new ones made
 * in a window of their own.
 */
export function WorkspaceBoardsPage({
  workspaceId,
  query,
  onQueryChange,
}: {
  workspaceId: string;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const workspace = useQuery(workspaceQuery(workspaceId));
  const boards = useQuery(workspaceBoardsQuery(workspaceId));
  const members = useQuery(workspaceMembersQuery(workspaceId));
  const agents = useQuery(workspaceAgentsQuery(workspaceId));
  const arrangement = useListArrangement(boards.data?.items ?? [], storageKeys(workspaceId));

  if (workspace.isError) {
    return <ErrorMessage title="Could not load the workspace." error={workspace.error} />;
  }
  if (boards.isError) {
    return <ErrorMessage title="Could not load the boards." error={boards.error} />;
  }
  if (workspace.isPending || boards.isPending) {
    return <p className="p-6 text-muted-foreground">Loading boards...</p>;
  }
  const all = boards.data.items;
  const shown = filterBoards(arrangement.arranged, query);

  return (
    <>
      <WorkspaceBar
        workspace={workspace.data}
        memberCount={members.data?.items.length}
        agentCount={agents.data?.items.length}
      />
      <main className="px-4 pb-6">
        <div className="@container mx-auto mt-7 flex max-w-(--home-max-width) flex-col gap-4">
          <WorkspaceDescription workspace={workspace.data} />
          <BoardsHeading
            workspaceId={workspaceId}
            controls={
              all.length > 0 && (
                <>
                  <SearchToggle label="Search boards" query={query} onQueryChange={onQueryChange} />
                  <SortMenu sort={arrangement.sort} onSortChange={arrangement.changeSort} />
                  <ViewToggle view={arrangement.view} onViewChange={arrangement.changeView} />
                </>
              )
            }
          />
          <hr className="border-(--home-divider)" />
          {all.length === 0 ? (
            <p className="text-muted-foreground text-sm">No boards yet.</p>
          ) : shown.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground text-sm">
              No boards match “{query.trim()}”.
            </p>
          ) : (
            <ArrangedList
              label="Boards"
              view={arrangement.view}
              gridRows="auto-rows-[minmax(84px,auto)]"
              itemName={(id) => `board "${shown.find((board) => board.id === id)?.name ?? ""}"`}
              onMove={(from, to) => arrangement.move(shown, from, to)}
            >
              {shown.map((board, index) => (
                <BoardCard
                  key={board.id}
                  board={board}
                  view={arrangement.view}
                  index={index}
                  pinned={arrangement.isPinned(board.id)}
                  onPinnedChange={(pin) => arrangement.changePinned(board.id, pin)}
                />
              ))}
            </ArrangedList>
          )}
        </div>
      </main>
    </>
  );
}

/**
 * The section's title with its controls, such as its search, and a button that opens the window
 * that makes a board.
 */
function BoardsHeading({ workspaceId, controls }: { workspaceId: string; controls: ReactNode }) {
  const windows = useAppWindows();
  const open = newBoardWindowOf(windows.open)?.workspaceId === workspaceId;

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 className="font-bold text-2xl/8 tracking-[-0.01em]">Boards</h2>
      <div className="flex flex-wrap items-center gap-2">
        {controls}
        <Button
          aria-haspopup="dialog"
          aria-expanded={open}
          className="h-[30px] rounded-md text-[13px]"
          onClick={() => windows.show({ kind: "new-board", workspaceId })}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          New board
        </Button>
      </div>
    </div>
  );
}

/**
 * A board with how much it holds, which a click anywhere but on its buttons opens. It is dragged
 * by any part of it, or with the keyboard from its grip, among the pinned boards or the others.
 */
function BoardCard({
  board,
  view,
  index,
  pinned,
  onPinnedChange,
}: {
  board: BoardSummary;
  view: View;
  /** Its place among all the boards shown. */
  index: number;
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
}) {
  const { ref, handleRef, isDragging } = useArrangedItem(board.id, index, pinned);
  const inList = view === "list";

  return (
    <li
      ref={ref}
      className={cn(
        ARRANGED_ITEM,
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-[12px] border bg-card px-4 ring-ring transition-colors hover:border-foreground/20 has-[a:focus-visible]:ring-2",
        inList
          ? "content-center gap-y-0.5 py-2.5 @lg:flex @lg:gap-x-4"
          : "content-between gap-y-2 pt-3.5 pb-3",
        isDragging && "cursor-grabbing shadow-lg",
      )}
    >
      <Link
        to="/boards/$boardId"
        params={{ boardId: board.id }}
        // Its `after` spreads the link over the whole card, under what is `relative`.
        className="min-w-0 font-semibold text-[15px] wrap-anywhere outline-none after:absolute after:inset-0 @lg:mr-auto"
      >
        {board.name}
      </Link>
      <ItemActions
        name={board.name}
        handleRef={handleRef}
        pinned={pinned}
        onPinnedChange={onPinnedChange}
        className={cn(inList && "@lg:order-last")}
      />
      <span className="col-span-full text-muted-foreground text-xs">
        {boardContentsText(board)}
      </span>
    </li>
  );
}
