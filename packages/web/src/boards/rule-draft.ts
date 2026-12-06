import type { UnlockCondition } from "@kanbranch/api-client";
import { MAX_GROUP_DEPTH } from "@kanbranch/core";

/** A condition with children: `all`, `any` or `atLeast`. */
export type RuleGroup = Exclude<UnlockCondition, { type: "cardDone" }>;
export type GroupType = RuleGroup["type"];

/** Group types as people read them, in the order the editor offers them. */
export const GROUP_LABELS: Readonly<Record<GroupType, string>> = {
  all: "All of",
  any: "Any of",
  atLeast: "At least",
};

export function isGroupType(value: string): value is GroupType {
  return Object.hasOwn(GROUP_LABELS, value);
}

/** Child indexes from the root group down to a condition. `[]` is the root itself. */
export type RulePath = readonly number[];

export interface RuleProblem {
  readonly path: RulePath;
  readonly message: string;
}

/**
 * The root group to edit `rule` in. The editor always shows a group at the top: a lone card
 * condition becomes "all of" that card, and no rule becomes the default spelled out, every
 * prerequisite in an "all of" group.
 */
export function draftOf(
  rule: UnlockCondition | null,
  prerequisiteIds: readonly string[],
): RuleGroup {
  if (rule === null) {
    return { type: "all", conditions: prerequisiteIds.map(cardCondition) };
  }
  return rule.type === "cardDone" ? { type: "all", conditions: [rule] } : rule;
}

export function cardCondition(card: string): UnlockCondition {
  return { type: "cardDone", card };
}

/** Whether a group at `path` may hold another group, within core's nesting limit. */
export function canNestAt(path: RulePath): boolean {
  return path.length + 1 < MAX_GROUP_DEPTH;
}

/**
 * The rule with the condition at `path` replaced by `update` of it.
 *
 * @throws Error if `path` leads nowhere, or `update` turns the root into a card condition.
 */
export function updateAt(
  root: RuleGroup,
  path: RulePath,
  update: (condition: UnlockCondition) => UnlockCondition,
): RuleGroup {
  const updated = updateCondition(root, path, update);
  if (updated.type === "cardDone") {
    throw new Error("The root of a rule must stay a group.");
  }
  return updated;
}

/**
 * The rule with the group at `path` replaced by `update` of it.
 *
 * @throws Error if `path` does not lead to a group.
 */
export function updateGroupAt(
  root: RuleGroup,
  path: RulePath,
  update: (group: RuleGroup) => RuleGroup,
): RuleGroup {
  return updateAt(root, path, (condition) => update(asGroup(condition, path)));
}

/**
 * The card to add to `group` next: the first of `prerequisiteIds` it does not list yet, or the
 * first one when it lists them all. Undefined without prerequisites.
 */
export function nextCardFor(
  group: RuleGroup,
  prerequisiteIds: readonly string[],
): string | undefined {
  const listed = new Set(
    group.conditions.flatMap((condition) => (condition.type === "cardDone" ? condition.card : [])),
  );
  return prerequisiteIds.find((id) => !listed.has(id)) ?? prerequisiteIds[0];
}

/**
 * The rule without the condition at `path`.
 *
 * @throws Error if `path` is the root or leads nowhere.
 */
export function removeAt(root: RuleGroup, path: RulePath): RuleGroup {
  const index = path.at(-1);
  if (index === undefined) {
    throw new Error("The root of a rule cannot be removed.");
  }
  return updateGroupAt(root, path.slice(0, -1), (group) => {
    if (group.conditions[index] === undefined) {
      throw new Error(`Rule path ${path.join(".")} leads nowhere.`);
    }
    return { ...group, conditions: group.conditions.toSpliced(index, 1) };
  });
}

/** `group` as another group type, with the same children. "At least" starts at one. */
export function withType(group: RuleGroup, type: GroupType): RuleGroup {
  if (type === "atLeast") {
    const count = group.type === "atLeast" ? group.count : 1;
    return { type, count, conditions: group.conditions };
  }
  return { type, conditions: group.conditions };
}

/**
 * What stops the rule from being saved, worded for people, each at the group it concerns.
 * Mirrors what core's schema rejects. An empty root "all of" is allowed: it always unlocks.
 */
export function ruleProblems(root: RuleGroup): RuleProblem[] {
  const problems: RuleProblem[] = [];

  function visit(group: RuleGroup, path: RulePath): void {
    const size = group.conditions.length;
    const mayBeEmpty = path.length === 0 && group.type === "all";
    if (size === 0 && !mayBeEmpty) {
      problems.push({
        path,
        message:
          path.length === 0
            ? "Add a card or a group."
            : "Add a card or a group, or remove this group.",
      });
    } else if (group.type === "atLeast" && (!Number.isInteger(group.count) || group.count < 1)) {
      problems.push({ path, message: "Enter a whole number, 1 or more." });
    } else if (group.type === "atLeast" && group.count > size) {
      problems.push({ path, message: `Needs ${group.count}, but only ${size} listed.` });
    }
    group.conditions.forEach((child, index) => {
      if (child.type !== "cardDone") {
        visit(child, [...path, index]);
      }
    });
  }

  visit(root, []);
  return problems;
}

function updateCondition(
  condition: UnlockCondition,
  path: RulePath,
  update: (condition: UnlockCondition) => UnlockCondition,
): UnlockCondition {
  const [index, ...rest] = path;
  if (index === undefined) {
    return update(condition);
  }
  const group = asGroup(condition, path);
  const child = group.conditions[index];
  if (child === undefined) {
    throw new Error(`Rule path ${path.join(".")} leads nowhere.`);
  }
  return {
    ...group,
    conditions: group.conditions.with(index, updateCondition(child, rest, update)),
  };
}

function asGroup(condition: UnlockCondition, path: RulePath): RuleGroup {
  if (condition.type === "cardDone") {
    throw new Error(`Rule path ${path.join(".")} goes through a card condition.`);
  }
  return condition;
}
