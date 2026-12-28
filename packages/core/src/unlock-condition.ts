import { z } from "zod";
import type { ColumnCategory } from "./column-category";
import { guardedArray } from "./guarded-array";

/** Met when the card sits in a column of the `done` category. */
export interface CardDoneCondition<Id extends string = string> {
  readonly type: "cardDone";
  readonly card: Id;
}

/** Met when every child is met. An empty group is always met. */
export interface AllCondition<Id extends string = string> {
  readonly type: "all";
  readonly conditions: readonly UnlockCondition<Id>[];
}

/** Met when at least one child is met. */
export interface AnyCondition<Id extends string = string> {
  readonly type: "any";
  readonly conditions: readonly UnlockCondition<Id>[];
}

/** Met when at least `count` children are met. */
export interface AtLeastCondition<Id extends string = string> {
  readonly type: "atLeast";
  readonly count: number;
  readonly conditions: readonly UnlockCondition<Id>[];
}

/**
 * User-defined rule deciding when a card unlocks. Stored as JSON, so it is data, never code.
 *
 * Add a condition type by extending this union, the schema and `isConditionMet`; the
 * compiler then points at every other place that must handle it.
 */
export type UnlockCondition<Id extends string = string> =
  | CardDoneCondition<Id>
  | AllCondition<Id>
  | AnyCondition<Id>
  | AtLeastCondition<Id>;

/** What `isConditionMet` needs to know about the board. */
export interface UnlockContext<Id extends string = string> {
  categoryOf(card: Id): ColumnCategory;
}

/** How deep groups (`all`, `any`, `atLeast`) may nest. Bounds parsing and evaluation cost. */
export const MAX_GROUP_DEPTH = 8;

const GROUP_TYPES: ReadonlySet<unknown> = new Set(["all", "any", "atLeast"]);

const cardDoneSchema = z.strictObject({
  type: z.literal("cardDone"),
  card: z.string().min(1),
});

/** Every condition type, with groups taking `children` as their child schema. */
function conditionUnion(children: z.ZodType<UnlockCondition>) {
  return z.discriminatedUnion("type", [
    cardDoneSchema,
    z.strictObject({
      type: z.literal("all"),
      conditions: guardedArray(children),
    }),
    z.strictObject({
      type: z.literal("any"),
      conditions: guardedArray(children).min(1),
    }),
    z
      .strictObject({
        type: z.literal("atLeast"),
        count: z.int().min(1),
        conditions: guardedArray(children).min(1),
      })
      .refine((condition) => condition.count <= condition.conditions.length, {
        message: "count cannot exceed the number of conditions.",
        path: ["count"],
      }),
  ]);
}

/**
 * Built level by level instead of recursively, so input nested past the limit is rejected
 * without ever being walked further.
 */
function depthLimitedSchema(groupLevelsLeft: number): z.ZodType<UnlockCondition> {
  if (groupLevelsLeft === 0) {
    return z.discriminatedUnion("type", [cardDoneSchema], {
      error: (issue) =>
        isRecord(issue.input) && GROUP_TYPES.has(issue.input.type)
          ? `Groups can nest at most ${MAX_GROUP_DEPTH} levels deep.`
          : undefined,
    });
  }
  return conditionUnion(depthLimitedSchema(groupLevelsLeft - 1));
}

/**
 * Validates untrusted input (API bodies, MCP calls, stored JSON) into an `UnlockCondition`.
 *
 * Rejects unknown fields, `any` and `atLeast` groups that can never be met, and nesting past
 * `MAX_GROUP_DEPTH`.
 */
export const unlockConditionSchema: z.ZodType<UnlockCondition> =
  depthLimitedSchema(MAX_GROUP_DEPTH);

/**
 * The same shape as `unlockConditionSchema`, written recursively. For generating docs and
 * JSON Schema (it stays small and self-referencing); never use it to validate untrusted
 * input, since it has no depth limit.
 *
 * A factory rather than a constant: libraries that extend zod, such as OpenAPI generators,
 * only see schemas created after they load.
 */
export function createUnlockConditionShape(): z.ZodType<UnlockCondition> {
  const shape: z.ZodType<UnlockCondition> = z.lazy(() => conditionUnion(shape));
  return shape;
}

/**
 * Whether `condition` is met on the board described by `context`.
 *
 * Expects a condition that passed `unlockConditionSchema`. Errors from `context`, such as an
 * unknown card, propagate unchanged.
 */
export function isConditionMet<Id extends string>(
  condition: UnlockCondition<Id>,
  context: UnlockContext<Id>,
): boolean {
  switch (condition.type) {
    case "cardDone":
      return context.categoryOf(condition.card) === "done";
    case "all":
      return condition.conditions.every((child) => isConditionMet(child, context));
    case "any":
      return condition.conditions.some((child) => isConditionMet(child, context));
    case "atLeast": {
      let stillNeeded = condition.count;
      for (const child of condition.conditions) {
        if (stillNeeded <= 0) {
          break;
        }
        if (isConditionMet(child, context)) {
          stillNeeded -= 1;
        }
      }
      return stillNeeded <= 0;
    }
    default: {
      const unhandled: never = condition;
      throw new Error(`Unhandled unlock condition: ${JSON.stringify(unhandled)}`);
    }
  }
}

/**
 * The cards that keep `condition` from being met: those not done, in the parts of it that are
 * not met yet. Each once, in the order first found; none when it is met.
 *
 * It need not take all of them to meet it, as in an `any` group.
 */
export function blockingCards<Id extends string>(
  condition: UnlockCondition<Id>,
  context: UnlockContext<Id>,
): Set<Id> {
  if (isConditionMet(condition, context)) {
    return new Set();
  }
  if (condition.type === "cardDone") {
    return new Set([condition.card]);
  }
  return new Set(condition.conditions.flatMap((child) => [...blockingCards(child, context)]));
}

/** Every card `condition` mentions, each once, in the order first found. */
export function referencedCards<Id extends string>(condition: UnlockCondition<Id>): Set<Id> {
  const cards = new Set<Id>();
  const pending: UnlockCondition<Id>[] = [condition];
  // `pending` grows while this loop walks it.
  for (const current of pending) {
    switch (current.type) {
      case "cardDone":
        cards.add(current.card);
        break;
      case "all":
      case "any":
      case "atLeast":
        // One by one, as spreading very many into a call overflows the stack.
        for (const child of current.conditions) {
          pending.push(child);
        }
        break;
      default: {
        const unhandled: never = current;
        throw new Error(`Unhandled unlock condition: ${JSON.stringify(unhandled)}`);
      }
    }
  }
  return cards;
}

/** `condition` with each card it names replaced by what `cardOf` gives for it. */
export function mapCards<From extends string, To extends string>(
  condition: UnlockCondition<From>,
  cardOf: (card: From) => To,
): UnlockCondition<To> {
  if (condition.type === "cardDone") {
    return { ...condition, card: cardOf(condition.card) };
  }
  return {
    ...condition,
    conditions: condition.conditions.map((child) => mapCards(child, cardOf)),
  };
}

/**
 * `condition` with every reference to `card` taken out. Use when the card, or its dependency
 * on the rule's card, is deleted.
 *
 * The removed card no longer exists, so conditions about it are dropped and the rest keeps
 * its meaning over the remaining cards:
 * - a group left with nothing to check disappears from its parent, so "X or (A and B)"
 *   minus A and B becomes "X", not "X or (always met)";
 * - `atLeast` asks for no more children than it still has;
 * - a rule with nothing left becomes an empty `all`, which is always met. It does not fall
 *   back to the default rule, which could start gating on prerequisites the user left out.
 *
 * Returns a new object; the input is not modified. Groups that were already empty stay.
 */
export function removeCard<Id extends string>(
  condition: UnlockCondition<Id>,
  card: Id,
): UnlockCondition<Id> {
  return withoutCard(condition, card) ?? { type: "all", conditions: [] };
}

/** `undefined` when nothing is left to check. */
function withoutCard<Id extends string>(
  condition: UnlockCondition<Id>,
  card: Id,
): UnlockCondition<Id> | undefined {
  switch (condition.type) {
    case "cardDone":
      return condition.card === card ? undefined : condition;
    case "all":
    case "any":
    case "atLeast": {
      if (condition.conditions.length === 0) {
        return condition;
      }
      const remaining = condition.conditions.flatMap((child) => withoutCard(child, card) ?? []);
      if (remaining.length === 0) {
        return undefined;
      }
      if (condition.type === "atLeast") {
        return {
          ...condition,
          count: Math.min(condition.count, remaining.length),
          conditions: remaining,
        };
      }
      return { ...condition, conditions: remaining };
    }
    default: {
      const unhandled: never = condition;
      throw new Error(`Unhandled unlock condition: ${JSON.stringify(unhandled)}`);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
