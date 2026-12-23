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

/**
 * What keeps the parts of a well-formed export from fitting together, worded for people: names
 * and numbers used twice or naming nothing, links closing a loop, rules on cards that aren't
 * prerequisites. The database or the app would break on each; the API makes none of them.
 */
export function importIssues(file: WorkspaceExport): Issue[] {
  const { workspace, boards } = file;
  const issues: Issue[] = [];
  const report = (path: string, message: string) => issues.push({ path, message });

  function reportRepeated(path: string, what: string, names: readonly string[]): void {
    for (const name of repeated(names.map((each) => each.toLowerCase()))) {
      report(path, `${what} "${name}" is there twice.`);
    }
  }

  for (const kind of CARD_SCALES) {
    reportRepeated(
      `workspace.levels.${kind}`,
      `The ${kind} level`,
      workspace.levels[kind].map(({ name }) => name),
    );
  }
  reportRepeated(
    "workspace.tags",
    "The tag",
    workspace.tags.map(({ name }) => name),
  );

  const numbers = boards.flatMap((board) => cardsOf(board).map(({ number }) => number));
  for (const number of repeated(numbers)) {
    report("boards", `Two cards have the number #${number}.`);
  }
  if (numbers.some((number) => number > workspace.lastCardNumber)) {
    report("workspace.lastCardNumber", "Some cards have a number after the last one given.");
  }

  const tagNames = new Set(workspace.tags.map(({ name }) => name));
  for (const [index, board] of boards.entries()) {
    const path = `boards.${index}`;
    for (const kind of CARD_SCALES) {
      reportRepeated(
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
          report(path, `Card #${card.number} has a ${kind} its board lacks: "${level}".`);
        }
      }
    }
    for (const card of cardsOf(board)) {
      for (const tag of card.tags.filter((name) => !tagNames.has(name))) {
        report(path, `Card #${card.number} has a tag the workspace lacks: "${tag}".`);
      }
      for (const tag of repeated(card.tags)) {
        report(path, `Card #${card.number} has the tag "${tag}" twice.`);
      }
    }
    issues.push(...linkIssues(board, path));
  }
  return issues;
}

function linkIssues(board: ExportedBoard, path: string): Issue[] {
  const cards = cardsOf(board);
  const onBoard = new Set(cards.map(({ number }) => number));
  const broken = cards.flatMap(({ number, prerequisites }) => [
    ...prerequisites
      .filter((prerequisite) => !onBoard.has(prerequisite))
      .map((stranger) => `Card #${number} requires #${stranger}, which is not on its board.`),
    ...repeated(prerequisites).map((twice) => `Card #${number} requires #${twice} twice.`),
  ]);
  // The graph takes no such links, nor two cards with a number, which has been reported already.
  if (broken.length > 0 || onBoard.size < cards.length) {
    return broken.map((message) => ({ path, message }));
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
  const messages =
    cycle === undefined ? [] : [`Its cards require each other: ${cycle.join(", ")}.`];
  for (const { number, unlockCondition } of cards) {
    const strangers =
      unlockCondition === null ? [] : invalidReferences(refOf(number), unlockCondition, graph);
    if (strangers.length > 0) {
      messages.push(
        `The rule of card #${number} names cards it doesn't require: ${strangers.join(", ")}.`,
      );
    }
  }
  return messages.map((message) => ({ path, message }));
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
