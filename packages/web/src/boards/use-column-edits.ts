import { ensureOk, unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import {
  type ColumnChanges,
  type ColumnPlacement,
  type NewColumn,
  pendingColumn,
  withColumnAdded,
  withColumnChanged,
  withColumnMoved,
  withoutColumn,
} from "./column-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Adds a column to `boardId`, showing it at once. */
export function useCreateColumn(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ name, category, beforeId }: NewColumn) =>
      unwrap(
        api.POST("/api/v1/boards/{boardId}/columns", {
          params: { path: { boardId } },
          body: { name, category, beforeId },
        }),
      ),
    expected: (board, column) =>
      withColumnAdded(board, pendingColumn(board, column), column.beforeId),
  });
}

/** Renames a column or changes its category, showing the change and its locks at once. */
export function useUpdateColumn(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ columnId, changes }: { columnId: string; changes: ColumnChanges }) =>
      unwrap(
        api.PATCH("/api/v1/columns/{columnId}", { params: { path: { columnId } }, body: changes }),
      ),
    expected: (board, { columnId, changes }) => withColumnChanged(board, columnId, changes),
  });
}

export function useMoveColumn(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ columnId, beforeId }: ColumnPlacement) =>
      unwrap(
        api.POST("/api/v1/columns/{columnId}/move", {
          params: { path: { columnId } },
          body: { beforeId },
        }),
      ),
    expected: withColumnMoved,
  });
}

/** Deletes an empty column of `boardId`. */
export function useDeleteColumn(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: (columnId: string) =>
      ensureOk(api.DELETE("/api/v1/columns/{columnId}", { params: { path: { columnId } } })),
    expected: withoutColumn,
  });
}
