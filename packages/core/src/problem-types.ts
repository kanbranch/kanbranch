/** A problem the API answers with that clients tell apart from others with the same status. */
export interface ProblemType {
  /** The problem's `type`: a path on the server, whose page describes it. */
  readonly type: string;
  readonly title: string;
  readonly status: number;
  /** What happened and what a client can do about it, in Markdown. */
  readonly description: string;
}

/**
 * The problems with a `type` of their own, by kind. Every other problem is `about:blank` and
 * identified by its status alone.
 */
export const PROBLEM_TYPES = {
  dependencyCycle: {
    type: "/problems/dependency-cycle",
    title: "Dependency cycle",
    status: 409,
    description:
      "The prerequisites asked for would close a loop: a card would end up waiting on itself. " +
      "Nothing was changed. The problem's `cycle` lists the cards of the loop in dependency " +
      "order, the first repeated at the end; remove one of their links before adding this one.",
  },
  cardLocked: {
    type: "/problems/card-locked",
    title: "Card locked",
    status: 409,
    description:
      "A locked card would move to a later category, such as from not started to active or " +
      "done, and its board's lock policy blocks that. Nothing was changed. Meet the card's " +
      "unlock rule first, or set the board's lock policy to warn, which lets such moves through. " +
      "When a column's category changed, the problem's `lockedCards` lists the cards that " +
      "kept it from changing.",
  },
  cardChanged: {
    type: "/problems/card-changed",
    title: "Card changed",
    status: 412,
    description:
      "The card's title, description or unlock rule changed since the revision sent in " +
      "`If-Match`, so saving would overwrite someone else's change. Nothing was changed. " +
      "The problem's `revision` is the card's revision now: read the card again and redo the " +
      "change, or send that revision to save over it.",
  },
} as const satisfies Record<string, ProblemType>;

export type ProblemKind = keyof typeof PROBLEM_TYPES;

/**
 * The problem type whose page is at `/problems/<slug>`, if any.
 *
 * @param slug The last part of the problem's `type`, such as `card-locked`.
 */
export function problemTypeOf(slug: string): ProblemType | undefined {
  return Object.values(PROBLEM_TYPES).find(({ type }) => type === `/problems/${slug}`);
}
