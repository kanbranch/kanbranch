import type { BoardDetail } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { boardQuery } from "@/api/queries";

export interface BoardMutationOptions<Variables, Data> {
  /** The API call. */
  readonly mutationFn: (variables: Variables) => Promise<Data>;
  /** The board as the change will leave it, shown until the API answers. */
  readonly expected: (board: BoardDetail, variables: Variables) => BoardDetail;
  /** Runs once the API took the change, e.g. to refresh other queries that show the board. */
  readonly onSuccess?: (data: Data, variables: Variables) => unknown;
}

/**
 * A write to the board `boardId` that shows at once.
 *
 * The cached board takes the expected result right away and goes back if the API refuses
 * the change. Either way the board is fetched again afterwards.
 */
export function useBoardMutation<Variables, Data>(
  boardId: string,
  { mutationFn, expected, onSuccess }: BoardMutationOptions<Variables, Data>,
) {
  const queryClient = useQueryClient();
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
    onSuccess: (data, variables) => onSuccess?.(data, variables),
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
