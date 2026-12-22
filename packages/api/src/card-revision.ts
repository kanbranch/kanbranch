import { createHash } from "node:crypto";

/** What a card's revision covers: what a writer reads and then replaces as a whole. */
interface RevisedFields {
  readonly title: string;
  readonly description: string;
  readonly unlockCondition: unknown;
}

/**
 * A short hash of a card's title, description and unlock rule, which changes whenever one of them
 * does and only then: moving a card or rating it leaves it as it was. Clients send it back in
 * `If-Match` so a change saved since they read the card isn't overwritten without a word.
 */
export function cardRevision(card: RevisedFields): string {
  const content = canonicalJson([card.title, card.description, card.unlockCondition]);
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

/**
 * Whether an `If-Match` header names `revision`: one of its entity tags is it, in quotes as HTTP
 * writes them or bare, or `*`.
 */
export function matchesRevision(ifMatch: string, revision: string): boolean {
  return ifMatch
    .split(",")
    .map((tag) => tag.trim())
    .some((tag) => tag === "*" || tag.replace(/^"(.*)"$/, "$1") === revision);
}

/** JSON with object keys in order, so equal values give equal text whatever built them. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([first], [second]) => (first < second ? -1 : first > second ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
