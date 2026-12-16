import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { errorMessage } from "@/api/client";
import { workspaceBoardsQuery } from "@/api/queries";
import { ARRANGED_ITEM, ItemActions, useArrangedItem } from "@/components/arranged-list";
import type { View } from "@/components/list-controls";
import { type ListSort, sortItems } from "@/components/list-order";
import { NameInitial } from "@/components/name-initial";
import { cn } from "@/lib/utils";

/** The boards' order in a workspace's card: the latest change first. */
const BOARD_ORDER: ListSort = { key: "modified", order: "desc" };

/**
 * A workspace with its boards on the home page. In the list, a click anywhere but on a board or a
 * button opens it. It is dragged by any part of it, or with the keyboard from its grip, among the
 * pinned workspaces or among the others. In the grid, its boards scroll past `--home-boards-shown`.
 */
export function WorkspaceCard({
  workspace,
  view,
  index,
  pinned,
  onPinnedChange,
}: {
  workspace: Workspace;
  view: View;
  /** Its place among all the workspaces shown. */
  index: number;
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
}) {
  const boards = useQuery(workspaceBoardsQuery(workspace.id));
  const items = sortItems(boards.data?.items ?? [], BOARD_ORDER);
  const inList = view === "list";
  const { ref, handleRef, isDragging } = useArrangedItem(workspace.id, index, pinned);

  return (
    <li
      ref={ref}
      className={cn(
        ARRANGED_ITEM,
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-[12px] border bg-card px-4",
        inList
          ? "content-center gap-y-1 py-2.5 @lg:flex @lg:gap-x-4"
          : "content-start gap-y-3 pt-3.5 pb-4",
        isDragging && "cursor-grabbing shadow-lg",
      )}
    >
      <Link
        to="/workspaces/$workspaceId"
        params={{ workspaceId: workspace.id }}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-md font-semibold text-[15px] outline-none ring-ring focus-visible:ring-2",
          // Its `after` spreads the link over the whole row, under what is `relative`.
          inList && "after:absolute after:inset-0 @lg:mr-auto @lg:max-w-1/2 @lg:shrink-0",
        )}
      >
        <NameInitial name={workspace.name} className="rounded-[7px] border font-bold text-[11px]" />
        <span className="min-w-0 wrap-anywhere">{workspace.name}</span>
      </Link>
      <ItemActions
        name={workspace.name}
        handleRef={handleRef}
        pinned={pinned}
        onPinnedChange={onPinnedChange}
        className={cn(inList && "@lg:order-last")}
      />
      {boards.isError && (
        <p role="alert" className="col-span-full text-destructive text-sm">
          {errorMessage(boards.error)}
        </p>
      )}
      {boards.data?.items.length === 0 && (
        <p className="col-span-full text-muted-foreground text-sm">No boards yet.</p>
      )}
      {items.length > 0 && (
        <ul
          className={cn(
            "col-span-full flex min-w-0 font-medium text-sm",
            inList
              ? "flex-wrap gap-x-4 gap-y-1 text-muted-foreground"
              : "home-boards -mx-2 flex-col px-2",
          )}
        >
          {items.map((board) => (
            <li key={board.id} className="min-w-0">
              <Link
                to="/boards/$boardId"
                params={{ boardId: board.id }}
                title={inList ? undefined : board.name}
                className={cn(
                  "relative block rounded-md outline-none ring-ring focus-visible:ring-2",
                  inList
                    ? "wrap-anywhere hover:text-foreground"
                    : "-mx-2 truncate px-2 leading-(--home-board-height) hover:bg-accent focus-visible:ring-inset",
                )}
              >
                {board.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
