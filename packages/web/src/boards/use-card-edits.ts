import { ensureOk, unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import {
  type CardChanges,
  type NewCard,
  withCardAdded,
  withCardChanged,
  withoutCard,
} from "./card-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Adds a card last in its column on `boardId`, showing it at once. */
export function useCreateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ columnId, title }: NewCard) =>
      unwrap(
        api.POST("/api/v1/boards/{boardId}/cards", {
          params: { path: { boardId } },
          body: { columnId, title },
        }),
      ),
    expected: withCardAdded,
  });
}

/** Changes a card's text or unlock rule on `boardId`, showing the change and new locks at once. */
export function useUpdateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ cardId, changes }: { cardId: string; changes: CardChanges }) =>
      unwrap(api.PATCH("/api/v1/cards/{cardId}", { params: { path: { cardId } }, body: changes })),
    expected: (board, { cardId, changes }) => withCardChanged(board, cardId, changes),
  });
}

/** Deletes a card on `boardId` with its dependencies, showing the new locks at once. */
export function useDeleteCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: (cardId: string) =>
      ensureOk(api.DELETE("/api/v1/cards/{cardId}", { params: { path: { cardId } } })),
    expected: withoutCard,
  });
}
