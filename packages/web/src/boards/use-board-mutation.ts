import type { BoardDetail } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { boardQuery } from "@/api/queries";
import { placingTransition, type UndoStep } from "./board-undo";
import { putTreeSpots, shownSpotsToKeep } from "./tree-queries";
import { type TreeSpots, withTreeSpots } from "./tree-spots";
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
  /**
   * Whether the change leaves every card where the viewer saw it in the tree, instead of the
   * tree laying itself out again for it. Their places are saved first, and undone with it.
   */
  readonly keepsTree?: (variables: Variables) => boolean;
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
  { mutationFn, expected, onSuccess, undoStep, keepsTree }: BoardMutationOptions<Variables, Data>,
) {
  const queryClient = useQueryClient();
  const history = useUndoHistory();
  const { queryKey } = boardQuery(boardId);
  // The places each write in progress saves first, by its variables, as the call isn't told what
  // `onMutate` worked out.
  const spotsToSave = useRef(new Map<Variables, TreeSpots>());

  return useMutation({
    // Shares the board's key, so live updates can tell a write is in progress.
    mutationKey: queryKey,
    mutationFn: async (variables: Variables) => {
      const spots = spotsToSave.current.get(variables);
      if (spots !== undefined) {
        await putTreeSpots(boardId, spots);
      }
      return mutationFn(variables);
    },
    onMutate: async (variables: Variables) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      if (previous === undefined) {
        return { previous };
      }
      const spots = keepsTree?.(variables) ? shownSpotsToKeep(queryClient, previous) : {};
      if (Object.keys(spots).length === 0) {
        queryClient.setQueryData(queryKey, expected(previous, variables));
        return { previous };
      }
      spotsToSave.current.set(variables, spots);
      queryClient.setQueryData(queryKey, expected(withTreeSpots(previous, spots), variables));
      return { previous, placing: placingTransition(previous, spots) };
    },
    onSuccess: (data, variables, context) => {
      const step =
        context?.previous === undefined ? undefined : undoStep?.(variables, data, context.previous);
      if (step !== undefined) {
        const { placing } = context ?? {};
        history?.record(
          boardId,
          placing === undefined ? step : { ...step, transitions: [placing, ...step.transitions] },
        );
      }
      return onSuccess?.(data, variables);
    },
    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: (_data, _error, variables) => {
      spotsToSave.current.delete(variables);
      return queryClient.invalidateQueries({ queryKey });
    },
  });
}
