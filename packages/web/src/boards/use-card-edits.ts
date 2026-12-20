import { ensureOk, unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import {
  type CardEdit,
  type NewCard,
  withCardAdded,
  withCardEdited,
  withoutCard,
} from "./card-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Adds a card last in its column on `boardId`, showing it at once. */
export function useCreateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ columnId, title, tagIds }: NewCard) =>
      unwrap(
        api.POST("/api/v1/boards/{boardId}/cards", {
          params: { path: { boardId } },
          body: { columnId, title, ...(tagIds !== undefined && { tagIds: [...tagIds] }) },
        }),
      ),
    expected: withCardAdded,
  });
}

/**
 * Saves a card's form on `boardId` in one request, its links included, so it is saved whole or
 * not at all, showing the card and the new locks at once.
 */
export function useUpdateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ cardId, changes, revision }: CardEdit) =>
      unwrap(
        api.PATCH("/api/v1/cards/{cardId}", {
          params: {
            path: { cardId },
            header: revision === undefined ? {} : { "if-match": `"${revision}"` },
          },
          body: changes,
        }),
      ),
    expected: withCardEdited,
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
