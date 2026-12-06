import { api, ensureOk, unwrap } from "@/api/client";
import type { Dependency } from "@/api/types";
import { withDependency, withoutDependency } from "./dependency-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Makes one card require another on `boardId`, showing the new locks at once. */
export function useAddDependency(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ prerequisiteId, dependentId }: Dependency) =>
      unwrap(
        api.PUT("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
          params: { path: { cardId: dependentId, prerequisiteId } },
        }),
      ),
    expected: withDependency,
  });
}

/** Stops a card requiring another on `boardId`, showing the new locks at once. */
export function useRemoveDependency(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ prerequisiteId, dependentId }: Dependency) =>
      ensureOk(
        api.DELETE("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
          params: { path: { cardId: dependentId, prerequisiteId } },
        }),
      ),
    expected: withoutDependency,
  });
}
