import type { Dependency } from "@kanbranch/api-client";
import { ensureOk, unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import { linkingStep } from "./board-undo";
import { withDependency, withoutDependency } from "./dependency-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Asks the API to make a card require another. Safe to repeat. */
export function putDependency({ prerequisiteId, dependentId }: Dependency): Promise<Dependency> {
  return unwrap(
    api.PUT("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
      params: { path: { cardId: dependentId, prerequisiteId } },
    }),
  );
}

/** Asks the API to stop a card requiring another, which also takes it out of the card's rule. */
export function deleteDependency({ prerequisiteId, dependentId }: Dependency): Promise<void> {
  return ensureOk(
    api.DELETE("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
      params: { path: { cardId: dependentId, prerequisiteId } },
    }),
  );
}

/** Makes one card require another on `boardId`, showing the new locks at once. */
export function useAddDependency(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: putDependency,
    expected: withDependency,
    undoStep: (link, _answer, before) => linkingStep(before, link, true),
    keepsTree: () => true,
  });
}

/** Stops a card requiring another on `boardId`, showing the new locks at once. */
export function useRemoveDependency(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: deleteDependency,
    expected: withoutDependency,
    undoStep: (link, _answer, before) => linkingStep(before, link, false),
    keepsTree: () => true,
  });
}
