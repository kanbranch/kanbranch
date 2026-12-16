import type { BoardSummary } from "@kanbranch/api-client";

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
