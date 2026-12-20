import type { BoardSummary } from "@kanbranch/api-client";
import type { ListStorageKeys } from "@/components/arranged-list";

/**
 * Where a workspace's boards keep how they are arranged, on its page and the sidebar: the sort
 * and view are the same in every workspace, the own order and pins its own.
 */
export function boardListKeys(workspaceId: string): ListStorageKeys {
  const owner = { kind: "workspace", workspaceId } as const;
  return {
    sort: "kanbranch-boards-sort",
    view: "kanbranch-boards-view",
    order: { owner, name: "board-order", browserKey: `kanbranch-boards-order-${workspaceId}` },
    pinned: { owner, name: "pinned-boards", browserKey: `kanbranch-boards-pinned-${workspaceId}` },
  };
}

/** The boards whose name holds `query`, ignoring case and the spaces around it, in order. */
export function filterBoards(
  boards: readonly BoardSummary[],
  query: string,
): readonly BoardSummary[] {
  const needle = query.trim().toLocaleLowerCase();
  return needle === ""
    ? boards
    : boards.filter((board) => board.name.toLocaleLowerCase().includes(needle));
}

/** How much a board holds, in words: "3 columns · 3 cards · 1 done". */
export function boardContentsText(board: BoardSummary): string {
  return [
    counted(board.columnCount, "column", "columns"),
    counted(board.cardCount, "card", "cards"),
    `${board.doneCardCount} done`,
  ].join(" · ");
}

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}
