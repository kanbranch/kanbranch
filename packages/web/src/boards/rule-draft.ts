import { toApiCondition, type UnlockCondition } from "@kanbranch/api-client";
import { MAX_GROUP_DEPTH, referencedCards, removeCard } from "@kanbranch/core";

/**
 * A rule condition as the editor holds it: the API's shape plus a `key` that stays with the
 * condition while it is edited, so React keeps each row's elements, and focus, with it.
 */
export type DraftCondition = DraftCard | DraftGroup;

export interface DraftCard {
  readonly key: string;
  readonly type: "cardDone";
  readonly card: string;
}

/** A condition with children: `all`, `any` or `atLeast`. */
export type DraftGroup =
  | {
      readonly key: string;
      readonly type: "all" | "any";
      readonly conditions: readonly DraftCondition[];
    }
  | {
      readonly key: string;
      readonly type: "atLeast";
      readonly count: number;
      readonly conditions: readonly DraftCondition[];
    };

export type GroupType = DraftGroup["type"];

/** An unlock rule as a card's form holds it: the default, or a custom one. */
export interface RuleDraft {
  /** False for the default rule: every prerequisite done. */
  readonly custom: boolean;
  /** The custom rule. It stays while the default is chosen, so switching back loses nothing. */
  readonly group: DraftGroup;
}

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

/** A control the editor moves focus to: a condition's Remove button, or a group's "+ Card". */
export interface FocusTarget {
  readonly control: "remove" | "addCard";
  readonly key: string;
}

let lastKey = 0;

/** A key no other condition on the page has. */
function newKey(): string {
  lastKey += 1;
  return `condition-${lastKey}`;
}

/**
 * The root group to edit `rule` in. The editor always shows a group at the top: a lone card
 * condition becomes "all of" that card, and no rule becomes the default spelled out, every
 * prerequisite in an "all of" group.
 */
export function draftOf(
  rule: UnlockCondition | null,
  prerequisiteIds: readonly string[],
): DraftGroup {
  if (rule === null) {
    return newGroup("all", prerequisiteIds.map(newCardCondition));
  }
  const draft = toDraft(rule);
  return draft.type === "cardDone" ? newGroup("all", [draft]) : draft;
}

/** The rule `draft` stands for, in the API's shape, without the editor's keys. */
export function ruleOf(draft: DraftCondition): UnlockCondition {
  return toApiCondition(draft);
}

/** The form's draft of `rule`, null for the default, on a card that requires `prerequisiteIds`. */
export function ruleDraftOf(
  rule: UnlockCondition | null,
  prerequisiteIds: readonly string[],
): RuleDraft {
  return { custom: rule !== null, group: draftOf(rule, prerequisiteIds) };
}

/** The rule `draft` saves, null for the default. */
export function chosenRule(draft: RuleDraft): UnlockCondition | null {
  return draft.custom ? ruleOf(draft.group) : null;
}

/** Whether two drafts save the same rule, whatever the keys of their conditions. */
export function isSameRule(one: RuleDraft, other: RuleDraft): boolean {
  // `ruleOf` writes every condition's fields in one order, so equal rules give equal JSON.
  return JSON.stringify(chosenRule(one)) === JSON.stringify(chosenRule(other));
}

/**
 * `draft` once its card also requires `cardId`. A chosen custom rule stays as it is: it counts
 * the new prerequisite only once someone adds it. Behind the default rule, the custom one starts
 * from every prerequisite, so it takes the new one too.
 */
export function withPrerequisite(draft: RuleDraft, cardId: string): RuleDraft {
  const { custom, group } = draft;
  if (custom || group.type !== "all") {
    return draft;
  }
  return {
    custom,
    group: { ...group, conditions: [...group.conditions, newCardCondition(cardId)] },
  };
}

/** `draft` once its card stops requiring `cardId`, taken out of the rule the way the API does. */
export function withoutPrerequisite(draft: RuleDraft, cardId: string): RuleDraft {
  const rule = ruleOf(draft.group);
  if (!referencedCards(rule).has(cardId)) {
    return draft;
  }
  return { ...draft, group: draftOf(toApiCondition(removeCard(rule, cardId)), []) };
}

/** Those of `prerequisiteIds` a custom rule doesn't name, so its card doesn't wait on them. */
export function leftOutOf(
  draft: RuleDraft,
  prerequisiteIds: readonly string[],
): ReadonlySet<string> {
  if (!draft.custom) {
    return new Set();
  }
  const named = referencedCards(ruleOf(draft.group));
  return new Set(prerequisiteIds.filter((id) => !named.has(id)));
}

export function newCardCondition(card: string): DraftCard {
  return { key: newKey(), type: "cardDone", card };
}

export function newGroup(
  type: "all" | "any",
  conditions: readonly DraftCondition[] = [],
): DraftGroup {
  return { key: newKey(), type, conditions };
}

/** Whether a group at `path` may hold another group, within core's nesting limit. */
export function canNestAt(path: RulePath): boolean {
  return path.length + 1 < MAX_GROUP_DEPTH;
}

/**
 * The rule with the condition at `path` replaced by `update` of it. Other conditions stay the
 * same objects, keys included.
 *
 * @throws Error if `path` leads nowhere, or `update` turns the root into a card condition.
 */
export function updateAt(
  root: DraftGroup,
  path: RulePath,
  update: (condition: DraftCondition) => DraftCondition,
): DraftGroup {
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
  root: DraftGroup,
  path: RulePath,
  update: (group: DraftGroup) => DraftGroup,
): DraftGroup {
  return updateAt(root, path, (condition) => update(asGroup(condition, path)));
}

/**
 * The card to add to `group` next: the first of `prerequisiteIds` it does not list yet, or the
 * first one when it lists them all. Undefined without prerequisites.
 */
export function nextCardFor(
  group: DraftGroup,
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
export function removeAt(root: DraftGroup, path: RulePath): DraftGroup {
  const { parentPath, index } = splitPath(root, path);
  return updateGroupAt(root, parentPath, (group) => ({
    ...group,
    conditions: group.conditions.toSpliced(index, 1),
  }));
}

/**
 * Where focus goes once the condition at `path` is removed, so keyboard users stay in the
 * rule: the Remove button of the condition after it, else of the one before it, else the
 * parent group's "+ Card".
 *
 * @throws Error if `path` is the root or leads nowhere.
 */
export function focusAfterRemoving(root: DraftGroup, path: RulePath): FocusTarget {
  const { parent, index } = splitPath(root, path);
  const neighbor = parent.conditions[index + 1] ?? parent.conditions[index - 1];
  return neighbor === undefined
    ? { control: "addCard", key: parent.key }
    : { control: "remove", key: neighbor.key };
}

/** `group` as another group type, with the same key and children. "At least" starts at one. */
export function withType(group: DraftGroup, type: GroupType): DraftGroup {
  const { key, conditions } = group;
  if (type === "atLeast") {
    const count = group.type === "atLeast" ? group.count : 1;
    return { key, type, count, conditions };
  }
  return { key, type, conditions };
}

/**
 * What stops the rule from being saved, worded for people, each at the group it concerns.
 * Mirrors what core's schema rejects. An empty root "all of" is allowed: it always unlocks.
 */
export function ruleProblems(root: DraftGroup): RuleProblem[] {
  const problems: RuleProblem[] = [];

  function visit(group: DraftGroup, path: RulePath): void {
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

/**
 * What stops `draft` from being saved over `saved`. A rule left as it was never does, so the
 * rest of the card can be saved even if agents gave it a rule this editor would not build.
 */
export function ruleDraftProblems(saved: RuleDraft, draft: RuleDraft): RuleProblem[] {
  return !draft.custom || isSameRule(saved, draft) ? [] : ruleProblems(draft.group);
}

function toDraft(condition: UnlockCondition): DraftCondition {
  switch (condition.type) {
    case "cardDone":
      return newCardCondition(condition.card);
    case "all":
    case "any":
      return newGroup(condition.type, condition.conditions.map(toDraft));
    case "atLeast":
      return {
        key: newKey(),
        type: "atLeast",
        count: condition.count,
        conditions: condition.conditions.map(toDraft),
      };
  }
}

/** The group holding the condition at `path`, its path, and the condition's index in it. */
function splitPath(
  root: DraftGroup,
  path: RulePath,
): { parent: DraftGroup; parentPath: RulePath; index: number } {
  const index = path.at(-1);
  if (index === undefined) {
    throw new Error("The root of a rule cannot be removed.");
  }
  const parentPath = path.slice(0, -1);
  const parent = asGroup(conditionAt(root, parentPath), parentPath);
  if (parent.conditions[index] === undefined) {
    throw new Error(`Rule path ${path.join(".")} leads nowhere.`);
  }
  return { parent, parentPath, index };
}

function conditionAt(root: DraftCondition, path: RulePath): DraftCondition {
  let condition = root;
  path.forEach((index, depth) => {
    const child = asGroup(condition, path.slice(0, depth)).conditions[index];
    if (child === undefined) {
      throw new Error(`Rule path ${path.join(".")} leads nowhere.`);
    }
    condition = child;
  });
  return condition;
}

function updateCondition(
  condition: DraftCondition,
  path: RulePath,
  update: (condition: DraftCondition) => DraftCondition,
): DraftCondition {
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

function asGroup(condition: DraftCondition, path: RulePath): DraftGroup {
  if (condition.type === "cardDone") {
    throw new Error(`Rule path ${path.join(".")} goes through a card condition.`);
  }
  return condition;
}
