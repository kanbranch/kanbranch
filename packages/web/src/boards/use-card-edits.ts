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
import { deleteDependency, putDependency } from "./use-dependency-edits";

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

/**
 * Saves a card's form on `boardId`, showing the card and the new locks at once.
 *
 * Links go one by one, before the card, whose rule may only name its prerequisites. If a request
 * fails, the ones before it stay saved, and saving again does the rest.
 */
export function useUpdateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: async ({ cardId, prerequisites, changes }: CardEdit) => {
      for (const prerequisiteId of prerequisites.added) {
        await putDependency({ prerequisiteId, dependentId: cardId });
      }
      for (const prerequisiteId of prerequisites.removed) {
        await deleteDependency({ prerequisiteId, dependentId: cardId });
      }
      if (changes !== undefined) {
        await unwrap(
          api.PATCH("/api/v1/cards/{cardId}", { params: { path: { cardId } }, body: changes }),
        );
      }
    },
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
