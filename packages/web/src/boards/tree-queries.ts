import { type BoardDetail, unwrap } from "@kanbranch/api-client";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { api } from "@/api/client";
import type { TreeArrangement } from "./tree-arrangement";
import { layoutTree } from "./tree-layout";
import { type Point, type TreeLayout, treeShape } from "./tree-shape";
import { spotsToKeep, type TreeSpots } from "./tree-spots";
import { leftOutColumnsNow } from "./use-hidden-columns";
import { arrangementNow } from "./use-tree-arrangement";

/**
 * The layout of the board's tree arranged as `arrangement` says, without the cards of the columns
 * `leftOut`, computed once per tree shape. Through the query cache, the last layout stays on
 * screen while a changed shape is laid out. `shownNow` gives the layout on screen, which the new
 * one keeps the links of where it can.
 */
export function treeLayoutQuery(
  board: BoardDetail,
  arrangement: TreeArrangement,
  leftOut?: ReadonlySet<string>,
  shownNow?: () => TreeLayout | undefined,
) {
  const shape = treeShape(board, arrangement, leftOut);
  return queryOptions({
    queryKey: ["tree-layout", shape],
    queryFn: () => layoutTree(shape, shownNow?.()),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

/** Asks the API to put cards of a board at `spots` in its tree. */
export function putTreeSpots(boardId: string, spots: TreeSpots): Promise<unknown> {
  return unwrap(
    api.PUT("/api/v1/boards/{boardId}/tree-spots", {
      params: { path: { boardId } },
      body: { spots: Object.entries(spots).map(([cardId, spot]) => ({ cardId, spot })) },
    }),
  );
}

/**
 * The places to save before a change to `board` so its tree keeps every card where the viewer saw
 * it, or none when they haven't seen its tree as it is now, or arrange it automatically, which
 * lays it out again instead.
 */
export function shownSpotsToKeep(
  queryClient: QueryClient,
  board: BoardDetail,
): Record<string, Point> {
  const arrangement = arrangementNow(queryClient, board.id);
  if (arrangement.kind !== "custom") {
    return {};
  }
  const { queryKey } = treeLayoutQuery(board, arrangement, leftOutColumnsNow(queryClient, board));
  const layout = queryClient.getQueryData<TreeLayout>(queryKey);
  return layout === undefined ? {} : spotsToKeep(board, layout);
}
