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
 * Saves a card's form on `boardId`, showing the card and the new locks at once.
 *
 * Links go one by one: new ones before the card, whose rule may only name its prerequisites, and
 * removed ones after it, since the API takes them out of the rule, which would change the
 * revision the card is saved with. If a request fails, the ones before it stay saved, and saving
 * again does the rest.
 */
export function useUpdateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: async ({ cardId, prerequisites, changes, revision }: CardEdit) => {
      for (const prerequisiteId of prerequisites.added) {
        await putDependency({ prerequisiteId, dependentId: cardId });
      }
      if (changes !== undefined) {
        await unwrap(
          api.PATCH("/api/v1/cards/{cardId}", {
            params: {
              path: { cardId },
              header: revision === undefined ? {} : { "if-match": `"${revision}"` },
            },
            body: changes,
          }),
        );
      }
      for (const prerequisiteId of prerequisites.removed) {
        await deleteDependency({ prerequisiteId, dependentId: cardId });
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
