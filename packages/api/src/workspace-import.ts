import {
  type BoardChange,
  CARD_SCALES,
  type CardAtChange,
  type CardEdits,
  DependencyGraph,
  invalidReferences,
  mapCards,
  referencedCards,
  type SetChange,
  type UnlockCondition,
} from "@kanbranch/core";
import type { Limited, Limits } from "./limits";
import type { Issue } from "./problem";
import type {
  ExportedBoard,
  ExportedCard,
  ExportedChange,
  WorkspaceExport,
} from "./workspace-export";

/** A card as the file's rules name it. */
const refOf = (number: number) => `#${number}`;

/** The number in a rule's `#12`, or undefined for anything else, such as an id. */
function numberIn(ref: string): number | undefined {
  const match = /^#([1-9]\d*)$/.exec(ref);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** How many problems of a file are told at most. A wrong one could have millions. */
const MAX_ISSUES = 100;

/**
 * What keeps a well-formed export out, worded for people: more of something than `limits` allow, or
 * parts that don't fit together, such as names and numbers used twice or naming nothing, links
 * closing a loop, and rules on cards that aren't prerequisites. The database or the app would break
 * on each of those; the API makes none of them.
 *
 * @returns The first ones found, at most `MAX_ISSUES`.
 */
export function importIssues(file: WorkspaceExport, limits: Limits): Issue[] {
  const issues: Issue[] = [];
  for (const issue of findIssues(file, limits)) {
    issues.push(issue);
    if (issues.length === MAX_ISSUES) {
      break;
    }
  }
  return issues;
}

/** Finds the issues one by one, so that whoever has enough of them can stop. */
function* findIssues({ workspace, boards }: WorkspaceExport, limits: Limits): Generator<Issue> {
  yield* tooMany("boards", boards, "boards", limits.boards);
  yield* tooMany("workspace.tags", workspace.tags, "tags", limits.tags);
  for (const kind of CARD_SCALES) {
    yield* tooMany(`workspace.levels.${kind}`, workspace.levels[kind], "levels", limits.levels);
  }
  for (const [index, board] of boards.entries()) {
    yield* tooMany(`boards.${index}.columns`, board.columns, "columns", limits.columns);
    yield* tooMany(`boards.${index}`, cardsOf(board), "cards", limits.cards);
    for (const kind of CARD_SCALES) {
      yield* tooMany(
        `boards.${index}.levels.${kind}`,
        board.levels[kind] ?? [],
        "levels",
        limits.levels,
      );
    }
  }

  for (const kind of CARD_SCALES) {
    yield* repeatedNames(
      `workspace.levels.${kind}`,
      `The ${kind} level`,
      workspace.levels[kind].map(({ name }) => name),
    );
  }
  yield* repeatedNames(
    "workspace.tags",
    "The tag",
    workspace.tags.map(({ name }) => name),
  );

  const numbers = boards.flatMap((board) => cardsOf(board).map(({ number }) => number));
  for (const number of repeated(numbers)) {
    yield { path: "boards", message: `Two cards have the number #${number}.` };
  }
  if (numbers.some((number) => number > workspace.lastCardNumber)) {
    yield {
      path: "workspace.lastCardNumber",
      message: "Some cards have a number after the last one given.",
    };
  }

  const tagNames = new Set(workspace.tags.map(({ name }) => name));
  for (const [index, board] of boards.entries()) {
    const path = `boards.${index}`;
    for (const kind of CARD_SCALES) {
      yield* repeatedNames(
        `${path}.levels.${kind}`,
        `The ${kind} level`,
        (board.levels[kind] ?? []).map(({ name }) => name),
      );
      const levels = new Set(
        (board.levels[kind] ?? workspace.levels[kind]).map(({ name }) => name),
      );
      for (const card of cardsOf(board)) {
        const level = card[kind];
        if (level !== null && !levels.has(level)) {
          yield {
            path,
            message: `Card #${card.number} has a ${kind} its board lacks: "${level}".`,
          };
        }
      }
    }
    for (const card of cardsOf(board)) {
      for (const tag of card.tags) {
        if (!tagNames.has(tag)) {
          yield { path, message: `Card #${card.number} has a tag the workspace lacks: "${tag}".` };
        }
      }
      for (const tag of repeated(card.tags)) {
        yield { path, message: `Card #${card.number} has the tag "${tag}" twice.` };
      }
    }
    for (const message of linkProblems(board)) {
      yield { path, message };
    }
  }
}

function* tooMany(
  path: string,
  items: readonly unknown[],
  what: Limited,
  most: number,
): Generator<Issue> {
  if (items.length > most) {
    yield { path, message: `It has ${items.length} ${what}, and may have ${most}.` };
  }
}

function* repeatedNames(path: string, what: string, names: readonly string[]): Generator<Issue> {
  for (const name of repeated(names.map((each) => each.toLowerCase()))) {
    yield { path, message: `${what} "${name}" is there twice.` };
  }
}

function* linkProblems(board: ExportedBoard): Generator<string> {
  const cards = cardsOf(board);
  const onBoard = new Set(cards.map(({ number }) => number));
  let broken = false;
  for (const { number, prerequisites } of cards) {
    for (const prerequisite of prerequisites) {
      if (!onBoard.has(prerequisite)) {
        broken = true;
        yield `Card #${number} requires #${prerequisite}, which is not on its board.`;
      }
    }
    for (const twice of repeated(prerequisites)) {
      broken = true;
      yield `Card #${number} requires #${twice} twice.`;
    }
  }
  // The graph takes no such links, nor two cards with a number, which has been reported already.
  if (broken || onBoard.size < cards.length) {
    return;
  }
  const graph = new DependencyGraph({
    nodes: cards.map(({ number }) => refOf(number)),
    dependencies: cards.flatMap(({ number, prerequisites }) =>
      prerequisites.map((prerequisite) => ({
        prerequisite: refOf(prerequisite),
        dependent: refOf(number),
      })),
    ),
  });
  const cycle = graph.findCycle();
  if (cycle !== undefined) {
    yield `Its cards require each other: ${cycle.join(", ")}.`;
  }
  for (const { number, unlockCondition } of cards) {
    const strangers =
      unlockCondition === null ? [] : invalidReferences(refOf(number), unlockCondition, graph);
    if (strangers.length > 0) {
      yield `The rule of card #${number} names cards it doesn't require: ${strangers.join(", ")}.`;
    }
  }
}

/** A board's cards, column by column. */
export function cardsOf(board: ExportedBoard): ExportedCard[] {
  return board.columns.flatMap(({ cards }) => cards);
}

/**
 * The numbers of every card the file names, each once, lowest first: those on its boards, and
 * those deleted since that its history still tells of.
 */
export function namedCardNumbers({ boards }: WorkspaceExport): number[] {
  const numbers = boards.flatMap((board) => [
    ...cardsOf(board).map(({ number }) => number),
    ...board.history.flatMap(({ change }) => numbersIn(change)),
  ]);
  return [...new Set(numbers)].sort((first, second) => first - second);
}

function numbersIn(change: ExportedChange): number[] {
  if (!("card" in change)) {
    return [];
  }
  if (change.kind !== "cardEdited") {
    return [change.card.number];
  }
  const { prerequisites, unlockCondition } = change.edits;
  const rules = [unlockCondition?.from, unlockCondition?.to];
  return [
    change.card.number,
    ...[...(prerequisites?.added ?? []), ...(prerequisites?.removed ?? [])].map(
      ({ number }) => number,
    ),
    ...rules.flatMap((rule) =>
      rule ? [...referencedCards(rule)].flatMap((ref) => numberIn(ref) ?? []) : [],
    ),
  ];
}

/** The ids an import gives the cards a file names, for what names them by number there. */
export class ImportedCardIds {
  readonly #ids: ReadonlyMap<number, string>;

  constructor(ids: ReadonlyMap<number, string>) {
    this.#ids = ids;
  }

  /** @throws Error if the file doesn't name the card. */
  idOf(number: number): string {
    const id = this.#ids.get(number);
    if (id === undefined) {
      throw new Error(`Card #${number} got no id from the import.`);
    }
    return id;
  }

  /** The rule with its cards by id. Cards the export knew no number for keep their old id. */
  inRule(rule: UnlockCondition | null): UnlockCondition | null {
    return (
      rule &&
      mapCards(rule, (ref) => {
        const number = numberIn(ref);
        return number === undefined ? ref : this.idOf(number);
      })
    );
  }

  /** The change as a board's history keeps it. */
  inChange(change: ExportedChange): BoardChange {
    if (change.kind === "cardEdited") {
      return { ...change, card: this.#withId(change.card), edits: this.#inEdits(change.edits) };
    }
    return "card" in change ? { ...change, card: this.#withId(change.card) } : change;
  }

  #inEdits(edits: Extract<ExportedChange, { kind: "cardEdited" }>["edits"]): CardEdits {
    const { unlockCondition, prerequisites, ...others } = edits;
    return {
      ...others,
      ...(unlockCondition && {
        unlockCondition: {
          from: this.inRule(unlockCondition.from),
          to: this.inRule(unlockCondition.to),
        },
      }),
      ...(prerequisites && { prerequisites: this.#withIds(prerequisites) }),
    };
  }

  #withIds({ added, removed }: SetChange<Omit<CardAtChange, "id">>): SetChange<CardAtChange> {
    return {
      added: added.map((card) => this.#withId(card)),
      removed: removed.map((card) => this.#withId(card)),
    };
  }

  #withId({ number, title }: Omit<CardAtChange, "id">): CardAtChange {
    return { id: this.idOf(number), number, title };
  }
}

/** The values that come more than once, each once. */
function repeated<Value>(values: readonly Value[]): Value[] {
  const seen = new Set<Value>();
  const twice = new Set<Value>();
  for (const value of values) {
    (seen.has(value) ? twice : seen).add(value);
  }
  return [...twice];
}
