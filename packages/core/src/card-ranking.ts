import { CARD_SCALES, type CardScale } from "./card-scales";

/** Where a card's level sits on its scale: its index, lowest first, among `count` levels. */
export interface LevelPlace {
  readonly index: number;
  readonly count: number;
}

/** A card's level on each scale it is rated on. A scale it has no level of is left out. */
export type CardRating = Readonly<Partial<Record<CardScale, LevelPlace>>>;

/** Each scale's levels, lowest first, as far as rating a card needs them. */
export type RatingScales = Readonly<
  Record<CardScale, { readonly levels: readonly { readonly id: string }[] }>
>;

/**
 * Where a card's levels, by id for each scale or null for none, sit on `scales`. A level the scale
 * doesn't have is left out, like none.
 */
export function ratingOn(
  scales: RatingScales,
  levelIds: Readonly<Record<CardScale, string | null>>,
): CardRating {
  return Object.fromEntries(
    CARD_SCALES.flatMap((kind) => {
      const { levels } = scales[kind];
      const index = levels.findIndex((level) => level.id === levelIds[kind]);
      return index === -1 ? [] : [[kind, { index, count: levels.length }]];
    }),
  );
}

/**
 * What cards are ranked by: their priority, their complexity, or both as a score, their
 * priority's share of its scale minus their complexity's, so that urgent and easy cards rank
 * highest.
 */
export const RATING_KEYS = ["priority", "complexity", "score"] as const;
export type RatingKey = (typeof RATING_KEYS)[number];

/** A fraction, kept as two integers so that equal ones compare equal. */
interface Fraction {
  readonly numerator: number;
  readonly denominator: number;
}

/**
 * The items ranked by `key`, lowest first or, with `desc`, highest first. Items without what
 * `key` needs, a level or both levels for the score, come last either way. Ties of score go to the
 * higher priority, then to the lower complexity; other ties keep the order the items came in.
 *
 * @param ratingOf The rating of an item, e.g. of a card from its board's scales.
 */
export function rankByRating<Item>(
  items: readonly Item[],
  key: RatingKey,
  order: "asc" | "desc",
  ratingOf: (item: Item) => CardRating,
): Item[] {
  const rated: { item: Item; rank: readonly Fraction[] }[] = [];
  const unrated: Item[] = [];
  for (const item of items) {
    const rank = rankOf(key, ratingOf(item));
    if (rank === undefined) {
      unrated.push(item);
    } else {
      rated.push({ item, rank });
    }
  }
  const sign = order === "asc" ? 1 : -1;
  rated.sort((first, second) => sign * compareRanks(first.rank, second.rank));
  return [...rated.map(({ item }) => item), ...unrated];
}

/**
 * What an item is compared on for `key`, most significant first, each higher for a higher rank,
 * or undefined when it lacks a level `key` needs.
 */
function rankOf(key: RatingKey, rating: CardRating): readonly Fraction[] | undefined {
  const { priority, complexity } = rating;
  switch (key) {
    case "priority":
      return priority && [shareOf(priority)];
    case "complexity":
      return complexity && [shareOf(complexity)];
    case "score":
      return (
        priority &&
        complexity && [
          difference(shareOf(priority), shareOf(complexity)),
          shareOf(priority),
          negated(shareOf(complexity)),
        ]
      );
  }
}

/** A level's share of its scale: the lowest of 4 levels has 1/4, the highest 4/4. */
function shareOf({ index, count }: LevelPlace): Fraction {
  return { numerator: index + 1, denominator: count };
}

function difference(first: Fraction, second: Fraction): Fraction {
  return {
    numerator: first.numerator * second.denominator - second.numerator * first.denominator,
    denominator: first.denominator * second.denominator,
  };
}

function negated({ numerator, denominator }: Fraction): Fraction {
  return { numerator: -numerator, denominator };
}

function compareRanks(first: readonly Fraction[], second: readonly Fraction[]): number {
  for (const [place, fraction] of first.entries()) {
    const other = second[place];
    const compared =
      other === undefined
        ? 0
        : fraction.numerator * other.denominator - other.numerator * fraction.denominator;
    if (compared !== 0) {
      return compared;
    }
  }
  return 0;
}
