import type {
  BoardDetail,
  Card,
  CardScale,
  Column,
  Workspace,
  WorkspaceCard,
} from "@kanbranch/api-client";
import {
  CARD_SCALES,
  COLUMN_CATEGORIES,
  defaultUnlockCondition,
  LEVEL_COLORS,
  LOCK_POLICIES,
  rankByRating,
  ratingOn,
  WORKSPACE_ROLES,
  waitingOnText,
} from "@kanbranch/core";
import { z } from "zod";

// What the tools answer: the API's data reshaped for agents, which read boards column by
// column and need "why is this locked" in words. Each schema is also a tool's output schema.

/** Explained once per answer, in the board's columns; the server's instructions explain it too. */
const categoryEnum = z.enum(COLUMN_CATEGORIES);

const categorySchema = categoryEnum.describe(
  "not_started, active or done. Unlock rules check this, never column names.",
);

const cardNumberSchema = z
  .int()
  .positive()
  .describe("What people call the card, as #12: unique in its workspace, never reused.");

/** How much of each description a board shows unless asked for them whole. */
const DESCRIPTION_START_LENGTH = 200;

/** How much of a description a passage shows before the words a search found there. */
const PASSAGE_LEAD = 40;

/** A card's level of each scale, by name, left out when it has none. */
const cardLevelsSchema = {
  priority: z.string().optional().describe("Its priority level, if it has one."),
  complexity: z.string().optional().describe("Its complexity level, if it has one."),
};

/** A card's tags, by name, left out when it has none. */
const cardTagsSchema = {
  tags: z.array(z.string()).optional().describe("Its tags, if it has some."),
};

const cardSummarySchema = z.object({
  id: z.string(),
  number: cardNumberSchema,
  title: z.string(),
  description: z
    .string()
    .describe(
      `Markdown. Whole when asked for; otherwise its first ${DESCRIPTION_START_LENGTH} characters on one line, ending in … when cut.`,
    ),
  ...cardLevelsSchema,
  ...cardTagsSchema,
  locked: z.boolean().describe("Whether its unlock rule is unmet."),
  waitingOn: z
    .string()
    .optional()
    .describe("For locked cards: what the rule still waits on, by card title."),
  prerequisiteIds: z.array(z.string()).describe("The cards it requires."),
});

export const boardListSchema = z.object({
  workspaces: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z
        .string()
        .describe("Markdown about the workspace, such as its conventions. Empty when it has none."),
      role: z.enum(WORKSPACE_ROLES).describe("Your role in the workspace."),
      boards: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  ),
});

export const boardViewSchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  name: z.string(),
  lockPolicy: z
    .enum(LOCK_POLICIES)
    .describe("block: a locked card can't move to a later category. warn: it can, with a warning."),
  levels: z
    .object({ priority: z.array(z.string()), complexity: z.array(z.string()) })
    .describe("The levels its cards can have on each scale, lowest first."),
  tags: z
    .array(z.object({ name: z.string(), color: z.enum(LEVEL_COLORS) }))
    .describe("The tags its cards can have: its workspace's."),
  lastActivityAt: z
    .string()
    .describe("When it or anything on it last changed. wait_for_change takes it as since."),
  columns: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        category: categorySchema,
        cards: z.array(cardSummarySchema).describe("In display order."),
      }),
    )
    .describe("In display order."),
});

const cardRefSchema = z.object({ id: z.string(), number: cardNumberSchema, title: z.string() });

/** A card another one links to, whose number the card's own explains. */
const linkedCardSchema = z.object({ id: z.string(), number: z.int(), title: z.string() });

export const cardViewSchema = z.object({
  id: z.string(),
  number: cardNumberSchema,
  boardId: z.string(),
  title: z.string(),
  description: z.string(),
  revision: z
    .string()
    .describe(
      "Changes with its title, description or unlock rule. Give it to update_card so a change saved since you read the card isn't overwritten.",
    ),
  priority: z.string().nullable().describe("Its priority level, or null for none."),
  complexity: z.string().nullable().describe("Its complexity level, or null for none."),
  tags: z.array(z.string()).describe("Its tags, by name."),
  column: z.object({ id: z.string(), name: z.string(), category: categoryEnum }),
  locked: z.boolean().describe("Whether its unlock rule is unmet."),
  waitingOn: z.string().optional().describe("For a locked card: what the rule still waits on."),
  // Described rather than spelled out: the rule's full shape, which set_unlock_rule's input
  // gives, would make every tool answering with a card cost agents 2 kB more to list.
  unlockCondition: z
    .record(z.string(), z.unknown())
    .nullable()
    .describe(
      "The custom unlock rule over its prerequisites, as set_unlock_rule takes it, or null: then every prerequisite must be done.",
    ),
  prerequisites: z
    .array(linkedCardSchema.extend({ category: categoryEnum }))
    .describe("The cards it requires."),
  dependents: z
    .array(linkedCardSchema.extend({ locked: z.boolean() }))
    .describe("The cards that require it."),
});

const authorSchema = z
  .string()
  .nullable()
  .describe("By name, ending in (agent) for an agent, or null when unknown.");

/** A card in full with who added it and last changed it, which only get_card gives. */
export const cardDetailSchema = cardViewSchema.extend({
  addedBy: authorSchema,
  addedAt: z.string(),
  changedBy: authorSchema,
  changedAt: z
    .string()
    .describe("When its title, description, rule, levels, tags or column last changed."),
});

const readyCardSchema = cardRefSchema.extend({
  ...cardLevelsSchema,
  ...cardTagsSchema,
  column: z.string().describe("Column name."),
});

const foundCardSchema = cardRefSchema.extend({
  board: z.string().describe("Board name."),
  boardId: z.string(),
  column: z.string().describe("Column name."),
  category: categorySchema,
  description: z
    .string()
    .describe(
      `Markdown on one line: ${DESCRIPTION_START_LENGTH} characters or so from a little before where the words first show, or from its start, with … where cut.`,
    ),
});

export const foundCardsSchema = z.object({
  cards: z
    .array(foundCardSchema)
    .describe("Those with every word in their title first, then the most recently changed."),
  more: z
    .boolean()
    .describe("Whether more cards have the words: add words, or raise limit, to see them."),
});

export const readyCardsSchema = z.object({
  inProgress: z.array(readyCardSchema).describe("Unlocked cards in active columns."),
  canStart: z.array(readyCardSchema).describe("Unlocked cards in not_started columns."),
});

export type BoardList = z.infer<typeof boardListSchema>;
export type BoardView = z.infer<typeof boardViewSchema>;
export type CardView = z.infer<typeof cardViewSchema>;
export type CardDetail = z.infer<typeof cardDetailSchema>;
export type ReadyCards = z.infer<typeof readyCardsSchema>;
export type FoundCards = z.infer<typeof foundCardsSchema>;
type CardSummary = z.infer<typeof cardSummarySchema>;

export function boardList(
  workspaces: readonly { workspace: Workspace; boards: readonly { id: string; name: string }[] }[],
): BoardList {
  return {
    workspaces: workspaces.map(({ workspace, boards }) => ({
      id: workspace.id,
      name: workspace.name,
      description: workspace.description,
      role: workspace.role,
      boards: boards.map(({ id, name }) => ({ id, name })),
    })),
  };
}

/**
 * The board column by column, each card with its lock state, prerequisites and description.
 *
 * @param fullDescriptions Whether cards carry their whole description instead of its start,
 *   which keeps a big board's answer short.
 * @throws Error if a card sits in a column that is not on the board. The API never sends one.
 */
export function boardView(board: BoardDetail, fullDescriptions = false): BoardView {
  const index = new BoardIndex(board);
  return {
    id: board.id,
    workspaceId: board.workspaceId,
    name: board.name,
    lockPolicy: board.lockPolicy,
    levels: {
      priority: levelNamesOf(board, "priority"),
      complexity: levelNamesOf(board, "complexity"),
    },
    tags: board.tags.map(({ name, color }) => ({ name, color })),
    lastActivityAt: board.lastActivityAt,
    columns: board.columns.map((column) => ({
      id: column.id,
      name: column.name,
      category: column.category,
      cards: index.cardsIn(column.id).map((card) => index.summaryOf(card, fullDescriptions)),
    })),
  };
}

/** The names of the board's levels of `kind`, lowest first. */
export function levelNamesOf(board: BoardDetail, kind: CardScale): string[] {
  return board.scales[kind].levels.map((level) => level.name);
}

/** A description's first characters on one line, cut after a whole word and ending in … when cut. */
export function descriptionStart(description: string): string {
  const oneLine = description.replace(/\s+/g, " ").trim();
  if (oneLine.length <= DESCRIPTION_START_LENGTH) {
    return oneLine;
  }
  const cut = oneLine.slice(0, DESCRIPTION_START_LENGTH + 1);
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut.slice(0, DESCRIPTION_START_LENGTH);
  return `${words}…`;
}

/**
 * The first `limit` of the cards a search for `words` found, each with the passage of its
 * description where they show.
 *
 * @param found What the API found, which may be more than `limit`, to tell whether there is more.
 */
export function foundCards(
  found: readonly WorkspaceCard[],
  words: string,
  limit: number,
): FoundCards {
  const wordList = words.split(/\s+/).filter((word) => word !== "");
  return {
    cards: found.slice(0, limit).map((card) => ({
      id: card.id,
      number: card.number,
      title: card.title,
      board: card.boardName,
      boardId: card.boardId,
      column: card.columnName,
      category: card.category,
      description: passageWith(card.description, wordList),
    })),
    more: found.length > limit,
  };
}

/**
 * The passage of a description where one of `words` first shows, whatever its case: its start,
 * as `descriptionStart` gives it, when that shows the word, or else from a little before it.
 */
export function passageWith(description: string, words: readonly string[]): string {
  const oneLine = description.replace(/\s+/g, " ").trim();
  const lower = oneLine.toLowerCase();
  const matches = words
    .map((word) => ({ index: lower.indexOf(word.toLowerCase()), length: word.length }))
    .filter(({ index }) => index !== -1)
    .toSorted((first, second) => first.index - second.index);
  const [first] = matches;
  if (first === undefined || first.index + first.length <= DESCRIPTION_START_LENGTH) {
    return descriptionStart(oneLine);
  }
  const start = oneLine.lastIndexOf(" ", first.index - PASSAGE_LEAD) + 1;
  return `…${descriptionStart(oneLine.slice(start))}`;
}

/**
 * One card with its description, rule, prerequisites and dependents.
 *
 * @throws Error if the card is not on the board.
 */
export function cardView(board: BoardDetail, cardId: string): CardView {
  const index = new BoardIndex(board);
  const card = index.card(cardId);
  const column = index.column(card.columnId);
  const waitingOn = index.waitingOn(card);
  return {
    id: card.id,
    number: card.number,
    boardId: card.boardId,
    title: card.title,
    description: card.description,
    revision: card.revision,
    priority: index.levelName(card, "priority") ?? null,
    complexity: index.levelName(card, "complexity") ?? null,
    tags: index.tagNames(card),
    column: { id: column.id, name: column.name, category: column.category },
    locked: card.locked,
    ...(waitingOn === undefined ? {} : { waitingOn }),
    unlockCondition: card.unlockCondition,
    prerequisites: index.prerequisiteIdsOf(card.id).map((id) => {
      const prerequisite = index.card(id);
      return {
        id,
        number: prerequisite.number,
        title: prerequisite.title,
        category: index.column(prerequisite.columnId).category,
      };
    }),
    dependents: index.dependentIdsOf(card.id).map((id) => {
      const dependent = index.card(id);
      return { id, number: dependent.number, title: dependent.title, locked: dependent.locked };
    }),
  };
}

/**
 * One card in full, as `cardView` gives it, with who added it and last changed it.
 *
 * @throws Error if the card is not on the board.
 */
export function cardDetail(board: BoardDetail, cardId: string): CardDetail {
  const index = new BoardIndex(board);
  const card = index.card(cardId);
  return {
    ...cardView(board, cardId),
    addedBy: index.contributorName(card.createdBy),
    addedAt: card.createdAt,
    changedBy: index.contributorName(card.updatedBy),
    changedAt: card.updatedAt,
  };
}

/**
 * Unlocked cards that are not done, the work that can go on now, best first: the highest priority
 * for the least complexity, as the web's score sort ranks them, then the cards without both levels
 * in board order.
 */
export function readyCards(board: BoardDetail): ReadyCards {
  const index = new BoardIndex(board);
  const readyIn = (category: "active" | "not_started") => {
    const ready = board.columns
      .filter((column) => column.category === category)
      .flatMap((column) => index.cardsIn(column.id).filter((card) => !card.locked));
    return rankByRating(ready, "score", "desc", (card) =>
      ratingOn(board.scales, { priority: card.priorityId, complexity: card.complexityId }),
    ).map((card) => ({
      id: card.id,
      number: card.number,
      title: card.title,
      ...index.levelsOf(card),
      ...index.tagsOf(card),
      column: index.column(card.columnId).name,
    }));
  };
  return { inProgress: readyIn("active"), canStart: readyIn("not_started") };
}

/** Lookups over one board answer. */
class BoardIndex {
  readonly #board: BoardDetail;
  readonly #columns: ReadonlyMap<string, Column>;
  readonly #cards: ReadonlyMap<string, Card>;

  constructor(board: BoardDetail) {
    this.#board = board;
    this.#columns = new Map(board.columns.map((column) => [column.id, column]));
    this.#cards = new Map(board.cards.map((card) => [card.id, card]));
  }

  /** @throws Error if the column is not on the board. */
  column(id: string): Column {
    const column = this.#columns.get(id);
    if (column === undefined) {
      throw new Error(`Column ${id} is not on board ${this.#board.id}.`);
    }
    return column;
  }

  /** A contributor's name, marked when an agent, or null when the board doesn't name them. */
  contributorName(userId: string | null): string | null {
    const contributor = this.#board.contributors.find(({ id }) => id === userId);
    if (contributor === undefined) {
      return null;
    }
    return contributor.kind === "agent" ? `${contributor.name} (agent)` : contributor.name;
  }

  /** @throws Error if the card is not on the board. */
  card(id: string): Card {
    const card = this.#cards.get(id);
    if (card === undefined) {
      throw new Error(`Card ${id} is not on board ${this.#board.id}.`);
    }
    return card;
  }

  /** The column's cards in display order: the API sends them grouped and ordered. */
  cardsIn(columnId: string): Card[] {
    return this.#board.cards.filter((card) => card.columnId === columnId);
  }

  prerequisiteIdsOf(cardId: string): string[] {
    return this.#board.dependencies
      .filter((edge) => edge.dependentId === cardId)
      .map((edge) => edge.prerequisiteId);
  }

  dependentIdsOf(cardId: string): string[] {
    return this.#board.dependencies
      .filter((edge) => edge.prerequisiteId === cardId)
      .map((edge) => edge.dependentId);
  }

  summaryOf(card: Card, fullDescription: boolean): CardSummary {
    const waitingOn = this.waitingOn(card);
    return {
      id: card.id,
      number: card.number,
      title: card.title,
      description: fullDescription ? card.description : descriptionStart(card.description),
      ...this.levelsOf(card),
      ...this.tagsOf(card),
      locked: card.locked,
      ...(waitingOn === undefined ? {} : { waitingOn }),
      prerequisiteIds: this.prerequisiteIdsOf(card.id),
    };
  }

  /** The name of the card's level of `kind`, or undefined when it has none. */
  levelName(card: Card, kind: CardScale): string | undefined {
    const levelId = kind === "priority" ? card.priorityId : card.complexityId;
    return this.#board.scales[kind].levels.find((level) => level.id === levelId)?.name;
  }

  /** The card's levels by name, only those it has. */
  levelsOf(card: Card): { priority?: string; complexity?: string } {
    return Object.fromEntries(
      CARD_SCALES.flatMap((kind) => {
        const name = this.levelName(card, kind);
        return name === undefined ? [] : [[kind, name]];
      }),
    );
  }

  /** The names of the card's tags, as the board lists its tags. */
  tagNames(card: Card): string[] {
    return this.#board.tags.filter((tag) => card.tagIds.includes(tag.id)).map((tag) => tag.name);
  }

  /** The card's tags by name, left out when it has none. */
  tagsOf(card: Card): { tags?: string[] } {
    const tags = this.tagNames(card);
    return tags.length === 0 ? {} : { tags };
  }

  /** What a locked card's rule still waits on, in words. Undefined when unlocked. */
  waitingOn(card: Card): string | undefined {
    if (!card.locked) {
      return undefined;
    }
    const rule = card.unlockCondition ?? defaultUnlockCondition(this.prerequisiteIdsOf(card.id));
    return waitingOnText(rule, {
      isDone: (id) => {
        const other = this.#cards.get(id);
        return other !== undefined && this.column(other.columnId).category === "done";
      },
      titleOf: (id) => this.#cards.get(id)?.title ?? "a deleted card",
    });
  }
}
