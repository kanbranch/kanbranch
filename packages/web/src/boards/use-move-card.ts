import { unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import { applyPlacement, type CardPlacement } from "./card-moves";
import { useBoardMutation } from "./use-board-mutation";

/** Moves a card on `boardId` through the API, showing the move and its locks at once. */
export function useMoveCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ cardId, columnId, beforeId }: CardPlacement) =>
      unwrap(
        api.POST("/api/v1/cards/{cardId}/move", {
          params: { path: { cardId } },
          body: { columnId, beforeId },
        }),
      ),
    expected: applyPlacement,
  });
}
