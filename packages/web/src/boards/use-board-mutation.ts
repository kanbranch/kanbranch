import type { BoardDetail } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { boardQuery } from "@/api/queries";
import type { UndoStep } from "./board-undo";
import { useUndoHistory } from "./undo-history";

export interface BoardMutationOptions<Variables, Data> {
  /** The API call. */
  readonly mutationFn: (variables: Variables) => Promise<Data>;
  /** The board as the change will leave it, shown until the API answers. */
  readonly expected: (board: BoardDetail, variables: Variables) => BoardDetail;
  /** Runs once the API took the change, e.g. to refresh other queries that show the board. */
  readonly onSuccess?: (data: Data, variables: Variables) => unknown;
  /**
   * What Ctrl+Z takes back once the API took the change, from the board as it was before, if it
   * can be undone.
   */
  readonly undoStep?: (
    variables: Variables,
    data: Data,
    before: BoardDetail,
  ) => UndoStep | undefined;
}

/**
 * A write to the board `boardId` that shows at once.
 *
 * The cached board takes the expected result right away and goes back if the API refuses
 * the change. Either way the board is fetched again afterwards. With `undoStep`, the viewer's
 * undo history keeps how to take it back.
 */
export function useBoardMutation<Variables, Data>(
  boardId: string,
  { mutationFn, expected, onSuccess, undoStep }: BoardMutationOptions<Variables, Data>,
) {
  const queryClient = useQueryClient();
  const history = useUndoHistory();
  const { queryKey } = boardQuery(boardId);

  return useMutation({
    // Shares the board's key, so live updates can tell a write is in progress.
    mutationKey: queryKey,
    mutationFn,
    onMutate: async (variables: Variables) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      if (previous !== undefined) {
        queryClient.setQueryData(queryKey, expected(previous, variables));
      }
      return { previous };
    },
    onSuccess: (data, variables, context) => {
      const step =
        context?.previous === undefined ? undefined : undoStep?.(variables, data, context.previous);
      if (step !== undefined) {
        history?.record(boardId, step);
      }
      return onSuccess?.(data, variables);
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
