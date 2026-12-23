import { type MovedCard, unwrap } from "@kanbranch/api-client";
import { toast } from "sonner";
import { api } from "@/api/client";
import { arrangingStep, movingStep } from "./board-undo";
import {
  applyPlacement,
  type CardPlacement,
  type ColumnArrangement,
  withArrangement,
} from "./card-moves";
import { useBoardMutation } from "./use-board-mutation";

/** Why the board refused to move a locked card forward, in words. */
export const LOCKED_MOVE_TEXT = "It is locked: finish what it waits on before moving it forward.";

/** Says that the card titled `title`, which a move just took forward, is still locked. */
export function warnStillLocked(title: string): void {
  toast.warning(`"${title}" is still locked.`, {
    description: "Its unlock rule is not met yet. This board lets it move anyway.",
  });
}

/** Moves a card on `boardId` through the API, showing the move and its locks at once. */
export function useMoveCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: sendMove,
    expected: applyPlacement,
    undoStep: (placement, _moved, before) => movingStep(before, placement),
  });
}

/** Asks the API to move a card where `placement` says. */
export function sendMove({ cardId, columnId, beforeId }: CardPlacement): Promise<MovedCard> {
  return unwrap(
    api.POST("/api/v1/cards/{cardId}/move", {
      params: { path: { cardId } },
      body: { columnId, beforeId },
    }),
  );
}

/** Puts a column of `boardId` in a new custom order through the API, showing it at once. */
export function useArrangeCards(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ columnId, cardIds }: ColumnArrangement) =>
      unwrap(
        api.PUT("/api/v1/columns/{columnId}/card-order", {
          params: { path: { columnId } },
          body: { cardIds: [...cardIds] },
        }),
      ),
    expected: withArrangement,
    undoStep: (arrangement, _cards, before) => arrangingStep(before, arrangement),
  });
}
