import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { applyPlacement, type CardPlacement } from "./card-moves";

/**
 * Moves a card on `boardId` through the API.
 *
 * The cached board shows the move at once, locks included, and goes back if the API refuses
 * it. Either way the board is fetched again afterwards.
 */
export function useMoveCard(boardId: string) {
  const queryClient = useQueryClient();
  const { queryKey } = boardQuery(boardId);

  return useMutation({
    mutationFn: ({ cardId, columnId, beforeId }: CardPlacement) =>
      unwrap(
        api.POST("/api/v1/cards/{cardId}/move", {
          params: { path: { cardId } },
          body: { columnId, beforeId },
        }),
      ),
    onMutate: async (placement) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      if (previous !== undefined) {
        queryClient.setQueryData(queryKey, applyPlacement(previous, placement));
      }
      return { previous };
    },
    onError: (_error, _placement, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(queryKey, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
}
