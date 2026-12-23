import { ensureOk, unwrap } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@/api/client";
import { boardQuery, workspaceBoardsQuery } from "@/api/queries";
import type { BoardChanges } from "./board-settings";
import { boardEditingStep } from "./setup-undo";
import { useBoardMutation } from "./use-board-mutation";

/** Creates a board with the default columns. The answer is the whole board, ready to show. */
export function useCreateBoard(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      unwrap(
        api.POST("/api/v1/workspaces/{workspaceId}/boards", {
          params: { path: { workspaceId } },
          body: { name },
        }),
      ),
    onSuccess: (board) => queryClient.setQueryData(boardQuery(board.id).queryKey, board),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: workspaceBoardsQuery(workspaceId).queryKey }),
  });
}

/** Renames a board or changes its lock policy, showing the change at once. */
export function useUpdateBoard(boardId: string, workspaceId: string) {
  const queryClient = useQueryClient();
  return useBoardMutation(boardId, {
    mutationFn: (changes: BoardChanges) =>
      unwrap(
        api.PATCH("/api/v1/boards/{boardId}", { params: { path: { boardId } }, body: changes }),
      ),
    expected: (board, changes) => ({ ...board, ...changes }),
    undoStep: (changes, _board, before) => boardEditingStep(before, changes),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: workspaceBoardsQuery(workspaceId).queryKey }),
  });
}

/** Deletes a board with everything on it, then goes to its workspace's boards. */
export function useDeleteBoard(boardId: string, workspaceId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { queryKey } = boardQuery(boardId);
  return useMutation({
    // Shares the board's key, so live updates don't fetch the board while it goes away.
    mutationKey: queryKey,
    mutationFn: () =>
      ensureOk(api.DELETE("/api/v1/boards/{boardId}", { params: { path: { boardId } } })),
    onSuccess: async () => {
      await navigate({ to: "/workspaces/$workspaceId", params: { workspaceId } });
      queryClient.removeQueries({ queryKey });
      await queryClient.invalidateQueries({
        queryKey: workspaceBoardsQuery(workspaceId).queryKey,
      });
    },
  });
}
