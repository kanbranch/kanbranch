import { useSortable } from "@dnd-kit/react/sortable";
import type { Workspace } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { GripVerticalIcon, PinIcon } from "lucide-react";
import { errorMessage } from "@/api/client";
import { workspaceBoardsQuery } from "@/api/queries";
import { IconButton } from "@/components/icon-button";
import { NameInitial } from "@/components/name-initial";
import { cn } from "@/lib/utils";
import type { View } from "./workspace-controls";

const ACTION_CLASS =
  "size-6 rounded-md text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5";

/** Shown while the card is pointed at or holds the focus, and always on touch screens. */
const REVEALED_CLASS =
  "opacity-0 group-focus-within/workspace:opacity-100 group-hover/workspace:opacity-100 pointer-coarse:opacity-100";

/**
 * A workspace with its boards on the home page. In the list, a click anywhere but on a board or a
 * button opens it. It is dragged by any part of it, or with the keyboard from its grip, among the
 * pinned workspaces or among the others.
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
  const items = boards.data?.items ?? [];
  const inList = view === "list";
  const group = pinned ? "pinned" : "unpinned";
  const { ref, handleRef, isDragging } = useSortable({
    id: workspace.id,
    index,
    type: group,
    accept: group,
  });

  return (
    <li
      ref={ref}
      className={cn(
        "group/workspace relative grid min-w-0 cursor-grab select-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-[12px] border bg-card px-4",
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
      <div
        className={cn("relative -mr-1.5 flex shrink-0 items-center", inList && "@lg:order-last")}
      >
        <IconButton
          ref={handleRef}
          variant="ghost"
          label={`Move ${workspace.name}`}
          className={cn(ACTION_CLASS, REVEALED_CLASS, "cursor-grab")}
        >
          <GripVerticalIcon aria-hidden />
        </IconButton>
        <IconButton
          variant="ghost"
          label={pinned ? `Unpin ${workspace.name}` : `Pin ${workspace.name} to the top`}
          className={cn(ACTION_CLASS, pinned ? "text-foreground" : REVEALED_CLASS)}
          onClick={() => onPinnedChange(!pinned)}
        >
          <PinIcon aria-hidden className={cn(pinned && "fill-current")} />
        </IconButton>
      </div>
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
            inList ? "flex-wrap gap-x-4 gap-y-1 text-muted-foreground" : "flex-col gap-1",
          )}
        >
          {items.map((board) => (
            <li key={board.id} className="min-w-0">
              <Link
                to="/boards/$boardId"
                params={{ boardId: board.id }}
                className={cn(
                  "relative block rounded-md wrap-anywhere outline-none ring-ring focus-visible:ring-2",
                  inList ? "hover:text-foreground" : "-mx-2 px-2 py-1 hover:bg-accent",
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
