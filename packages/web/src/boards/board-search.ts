import type { Card } from "@kanbranch/api-client";

/** Which way to go from one match to the next. */
export type SearchStep = 1 | -1;

/** The words a board search looks for, in lowercase, each once. */
export function searchWordsOf(query: string): readonly string[] {
  return [
    ...new Set(
      query
        .toLocaleLowerCase()
        .split(/\s+/)
        .filter((word) => word !== ""),
    ),
  ];
}

/**
 * Whether `card` has each of `words` in its title or description, whatever their case. A word
 * such as `#12` also finds the card with that number.
 */
export function matchesSearch(card: Card, words: readonly string[]): boolean {
  const text = `${card.title}\n${card.description}`.toLocaleLowerCase();
  return words.every((word) => word === `#${card.number}` || text.includes(word));
}

/**
 * The ids of the `cards` that match `words`, in `shownOrder`, the order a view shows them in.
 * Without words, none match.
 */
export function searchMatches(
  cards: readonly Card[],
  shownOrder: readonly string[],
  words: readonly string[],
): readonly string[] {
  if (words.length === 0) {
    return [];
  }
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  return shownOrder.filter((cardId) => {
    const card = cardsById.get(cardId);
    return card !== undefined && matchesSearch(card, words);
  });
}

/** The match a search is on: the one picked while it still matches, else the first. */
export function currentMatch(
  matches: readonly string[],
  pickedId: string | undefined,
): string | undefined {
  return pickedId !== undefined && matches.includes(pickedId) ? pickedId : matches[0];
}

/** The match `step` leads to from `current`, going round at either end. */
export function steppedMatch(
  matches: readonly string[],
  current: string | undefined,
  step: SearchStep,
): string | undefined {
  const index = current === undefined ? -1 : matches.indexOf(current);
  if (index === -1) {
    return step === 1 ? matches[0] : matches.at(-1);
  }
  return matches[(index + step + matches.length) % matches.length];
}

/** Where a search is, in words: "2 of 5", or "No cards" when nothing matches. */
export function searchStatus(matches: readonly string[], current: string | undefined): string {
  if (matches.length === 0 || current === undefined) {
    return "No cards";
  }
  return `${matches.indexOf(current) + 1} of ${matches.length}`;
}

/** Whether two lists hold the same ids in the same order. */
export function sameOrder(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((id, index) => id === second[index]);
}
