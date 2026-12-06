import type { UnlockCondition } from "./unlock-condition";

/** What `waitingOnText` needs to know about the board. */
export interface RuleTextContext {
  isDone(cardId: string): boolean;
  titleOf(cardId: string): string;
}

/** Text for part of a rule, and whether it lists several things, so a parent wraps it. */
interface Phrase {
  readonly text: string;
  readonly compound: boolean;
}

/**
 * What a rule still waits on, in words, or undefined when it is met. Only unmet parts are
 * named: "Write the docs or Build the API", "Set up the repository and (Design or Spec)",
 * "2 of A, B or C".
 */
export function waitingOnText(rule: UnlockCondition, context: RuleTextContext): string | undefined {
  return unmetPhrase(rule, context)?.text;
}

function unmetPhrase(condition: UnlockCondition, context: RuleTextContext): Phrase | undefined {
  if (condition.type === "cardDone") {
    return context.isDone(condition.card)
      ? undefined
      : { text: context.titleOf(condition.card), compound: false };
  }

  const unmet = condition.conditions.flatMap((child) => unmetPhrase(child, context) ?? []);
  const metCount = condition.conditions.length - unmet.length;
  const needed = neededCount(condition, metCount, unmet.length);
  if (needed <= 0) {
    return undefined;
  }
  if (unmet.length === 0) {
    return { text: "a group with nothing in it", compound: false };
  }
  if (needed >= unmet.length) {
    return list(unmet, "and");
  }
  if (needed === 1) {
    return list(unmet, "or");
  }
  const options = list(unmet, "or").text;
  return { text: `${needed} ${metCount > 0 ? "more " : ""}of ${options}`, compound: true };
}

/** How many more unmet children the group needs. */
function neededCount(
  group: Exclude<UnlockCondition, { type: "cardDone" }>,
  metCount: number,
  unmetCount: number,
): number {
  switch (group.type) {
    case "all":
      return unmetCount;
    case "any":
      return metCount > 0 ? 0 : 1;
    case "atLeast":
      return group.count - metCount;
  }
}

/** "A", "A and B", "A, B and C", wrapping parts that list several things themselves. */
function list(phrases: readonly Phrase[], conjunction: "and" | "or"): Phrase {
  const texts = phrases.map((phrase) =>
    phrases.length > 1 && phrase.compound ? `(${phrase.text})` : phrase.text,
  );
  const last = texts.at(-1) ?? "";
  if (texts.length === 1) {
    return { text: last, compound: phrases[0]?.compound ?? false };
  }
  return { text: `${texts.slice(0, -1).join(", ")} ${conjunction} ${last}`, compound: true };
}
