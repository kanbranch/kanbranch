import { unwrap } from "@kanbranch/api-client";
import { api } from "@/api/client";
import { type RuleChange, withUnlockRule } from "./rule-edits";
import { useBoardMutation } from "./use-board-mutation";

/** Sets a card's unlock rule on `boardId`, showing the new locks at once. */
export function useSetUnlockRule(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ cardId, rule }: RuleChange) =>
      unwrap(
        api.PATCH("/api/v1/cards/{cardId}", {
          params: { path: { cardId } },
          body: { unlockCondition: rule },
        }),
      ),
    expected: withUnlockRule,
  });
}
