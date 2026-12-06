import type { UnlockCondition as CoreCondition } from "@kanbranch/core";
import type { UnlockCondition } from "@/api/types";

/** A rule from core in the API's shape: the same data, but core's arrays are readonly. */
export function toApiCondition(condition: CoreCondition): UnlockCondition {
  switch (condition.type) {
    case "cardDone":
      return { type: "cardDone", card: condition.card };
    case "all":
    case "any":
      return { type: condition.type, conditions: condition.conditions.map(toApiCondition) };
    case "atLeast":
      return {
        type: "atLeast",
        count: condition.count,
        conditions: condition.conditions.map(toApiCondition),
      };
  }
}
