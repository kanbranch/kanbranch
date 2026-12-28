import { z } from "@hono/zod-openapi";
import {
  type BoardChange,
  type CardAtChange,
  type CardEdits,
  type CardScale,
  guardedArray,
  mapCards,
  type SetChange,
  type UnlockCondition,
} from "@kanbranch/core";
import {
  boardChangeSchemaOf,
  cardEditsSchemaOf,
  categorySchema,
  contributorSchema,
  descriptionSchema,
  levelColorSchema,
  levelNameSchema,
  lockPolicySchema,
  nameSchema,
  newBoardColumnsSchema,
  tagNameSchema,
  titleSchema,
  unlockConditionField,
} from "./schemas";
import type { BoardRow } from "./store/boards";
import type { CardRow } from "./store/cards";
import type { WorkspaceContents } from "./store/workspace-contents";

// The file a workspace is exported to. It outlives the server that wrote it, so its shape is its
// own: things go by name or number, never by database id. Imports read it with the same schema,
// which refuses what it doesn't know, so any change to it raises the version.

export const EXPORT_FORMAT = "kanbranch-workspace";
export const EXPORT_VERSION = 1;

const MAX_CARD_NUMBER = 2_147_483_647;
const cardNumberSchema = z.int().positive().max(MAX_CARD_NUMBER);

const exportedAuthorSchema = contributorSchema
  .omit({ id: true })
  .strict()
  .nullable()
  .openapi({ description: "Null when unknown, such as when their account is gone." });

const exportedLevelSchema = z
  .strictObject({ name: levelNameSchema, color: levelColorSchema })
  .openapi("ExportedLevel", { description: "A level, which cards name." });

const exportedTagSchema = z
  .strictObject({ name: tagNameSchema, color: levelColorSchema })
  .openapi("ExportedTag", { description: "A tag, which cards name." });

const exportedCardAtChangeSchema = z
  .strictObject({ number: cardNumberSchema, title: z.string() })
  .openapi("ExportedCardAtChange", {
    description: "A card as a change found it, with its title then. It may be gone since.",
  });

const exportedChangeSchema = boardChangeSchemaOf(
  exportedCardAtChangeSchema,
  cardEditsSchemaOf(exportedCardAtChangeSchema).openapi("ExportedCardEdits"),
).openapi("ExportedBoardChange", {
  description: "A change to a board, as its history words it, with cards by number.",
});

const exportedCardSchema = z
  .strictObject({
    number: cardNumberSchema,
    title: titleSchema,
    description: descriptionSchema,
    prerequisites: guardedArray(cardNumberSchema).openapi({
      description: "The numbers of the cards of its board it requires, oldest link first.",
    }),
    unlockCondition: unlockConditionField.openapi({
      description:
        "Its rule, naming cards by number, as `#12`. Null means every prerequisite must be done.",
    }),
    priority: z.string().nullable().openapi({
      description: "A level of its board's `levels`, or of the workspace's when those are null.",
    }),
    complexity: z.string().nullable().openapi({ description: "As `priority`." }),
    tags: guardedArray(z.string()),
    createdAt: z.iso.datetime(),
    createdBy: exportedAuthorSchema,
    updatedAt: z.iso.datetime(),
    updatedBy: exportedAuthorSchema,
    arrivedAt: z.iso.datetime().openapi({ description: "When it came into its column." }),
  })
  .openapi("ExportedCard");

const exportedColumnSchema = z
  .strictObject({
    name: nameSchema,
    category: categorySchema,
    cards: guardedArray(exportedCardSchema).openapi({
      description: "Newest to the column first. Each person's own order is not included.",
    }),
  })
  .openapi("ExportedColumn");

const levelsSchema = guardedArray(exportedLevelSchema);
const boardLevelsSchema = levelsSchema.nullable().openapi({
  description: "Its own levels, lowest first, or null while it uses the workspace's.",
});

const exportedBoardSchema = z
  .strictObject({
    name: nameSchema,
    lockPolicy: lockPolicySchema,
    createdAt: z.iso.datetime(),
    levels: z.strictObject({ priority: boardLevelsSchema, complexity: boardLevelsSchema }),
    columns: guardedArray(exportedColumnSchema).openapi({ description: "In display order." }),
    history: guardedArray(
      z.strictObject({
        at: z.iso.datetime(),
        by: exportedAuthorSchema,
        change: exportedChangeSchema,
      }),
    ).openapi({ description: "Its changes, oldest first." }),
  })
  .openapi("ExportedBoard");

export const workspaceExportSchema = z
  .strictObject({
    format: z.literal(EXPORT_FORMAT, { error: "This is not a workspace exported by KanBranch." }),
    version: z.literal(EXPORT_VERSION, {
      error: "This version of KanBranch can't read the file. It may come from a newer one.",
    }),
    exportedAt: z.iso.datetime(),
    workspace: z.strictObject({
      name: nameSchema,
      description: descriptionSchema.openapi({ description: "Markdown." }),
      createdAt: z.iso.datetime(),
      lastCardNumber: z.int().nonnegative().max(MAX_CARD_NUMBER).openapi({
        description: "The number its newest card got, deleted cards included.",
      }),
      newBoardColumns: newBoardColumnsSchema.openapi({
        description: "The columns its new boards start with, or null for the default ones.",
      }),
      levels: z
        .strictObject({ priority: levelsSchema, complexity: levelsSchema })
        .openapi({ description: "Lowest first." }),
      tags: guardedArray(exportedTagSchema),
    }),
    boards: guardedArray(exportedBoardSchema).openapi({ description: "Oldest first." }),
  })
  .openapi("WorkspaceExport", {
    description:
      "All of a workspace's data, with things named by name or number instead of by id. It leaves out its members, its agents and their tokens, each person's own order of cards, places in the tree and preferences, and deleted cards that can still be restored.",
  });

export type WorkspaceExport = z.infer<typeof workspaceExportSchema>;
export type ExportedBoard = z.infer<typeof exportedBoardSchema>;
export type ExportedCard = z.infer<typeof exportedCardSchema>;
export type ExportedAuthor = z.infer<typeof exportedAuthorSchema>;
export type ExportedChange = z.infer<typeof exportedChangeSchema>;
type ExportedCardEdits = Extract<ExportedChange, { kind: "cardEdited" }>["edits"];

/** The file that holds `contents`, exported at `exportedAt`. */
export function toWorkspaceExport(contents: WorkspaceContents, exportedAt: Date): WorkspaceExport {
  const { workspace } = contents;
  const refs = new CardNumbers(contents);
  const columnsOf = Map.groupBy(contents.columns, (column) => column.boardId);
  const cardsOf = Map.groupBy(contents.cards, (card) => card.columnId);
  const changesOf = Map.groupBy(contents.changes, (change) => change.boardId);
  const tagsOf = Map.groupBy(contents.cardTags, ({ cardId }) => cardId);
  const linksOf = Map.groupBy(contents.dependencies, ({ dependent }) => dependent);
  const levelNames = new Map(contents.levels.map(({ id, name }) => [id, name]));

  function authorOf(userId: string | null): ExportedAuthor {
    const author = userId === null ? undefined : contents.contributors.get(userId);
    return author === undefined
      ? null
      : { name: author.name, kind: author.isAgent ? "agent" : "person" };
  }

  function levelsOf(boardId: string | null, kind: CardScale) {
    const scale = contents.scales.find((each) => each.boardId === boardId && each.kind === kind);
    return scale === undefined
      ? null
      : contents.levels.filter(({ scaleId }) => scaleId === scale.id).map(toLabel);
  }

  function toExportedCard(card: CardRow): ExportedCard {
    const levelName = (id: string | null) => (id === null ? null : (levelNames.get(id) ?? null));
    return {
      number: card.number,
      title: card.title,
      description: card.description,
      prerequisites: (linksOf.get(card.id) ?? []).map(({ prerequisite }) =>
        refs.numberOf(prerequisite),
      ),
      unlockCondition: refs.inRule(card.unlockCondition),
      priority: levelName(card.priorityId),
      complexity: levelName(card.complexityId),
      tags: (tagsOf.get(card.id) ?? []).map(({ tagName }) => tagName),
      createdAt: card.createdAt.toISOString(),
      createdBy: authorOf(card.createdBy),
      updatedAt: card.updatedAt.toISOString(),
      updatedBy: authorOf(card.updatedBy),
      arrivedAt: card.arrivedAt.toISOString(),
    };
  }

  function toExportedBoard(board: BoardRow): WorkspaceExport["boards"][number] {
    return {
      name: board.name,
      lockPolicy: board.lockPolicy,
      createdAt: board.createdAt.toISOString(),
      levels: {
        priority: levelsOf(board.id, "priority"),
        complexity: levelsOf(board.id, "complexity"),
      },
      columns: (columnsOf.get(board.id) ?? []).map(({ id, name, category }) => ({
        name,
        category,
        cards: (cardsOf.get(id) ?? []).map(toExportedCard),
      })),
      history: (changesOf.get(board.id) ?? []).map(({ at, actorId, change }) => ({
        at: at.toISOString(),
        by: authorOf(actorId),
        change: toExportedChange(change, refs),
      })),
    };
  }

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: exportedAt.toISOString(),
    workspace: {
      name: workspace.name,
      description: workspace.description,
      createdAt: workspace.createdAt.toISOString(),
      lastCardNumber: workspace.lastCardNumber,
      newBoardColumns:
        workspace.newBoardColumns?.map(({ name, category }) => ({ name, category })) ?? null,
      levels: {
        priority: levelsOf(null, "priority") ?? [],
        complexity: levelsOf(null, "complexity") ?? [],
      },
      tags: contents.tags.map(toLabel),
    },
    boards: contents.boards.map(toExportedBoard),
  };
}

/** The numbers of a workspace's cards by id, of deleted ones too where something still tells. */
class CardNumbers {
  readonly #numbers: ReadonlyMap<string, number>;

  constructor({ cards, deletedCards, changes }: WorkspaceContents) {
    this.#numbers = new Map(
      [...changes.flatMap(({ change }) => cardsNamedIn(change)), ...deletedCards, ...cards].map(
        ({ id, number }) => [id, number],
      ),
    );
  }

  /** @throws Error if no card has the id, as when it isn't the workspace's. */
  numberOf(cardId: string): number {
    const number = this.#numbers.get(cardId);
    if (number === undefined) {
      throw new Error(`Card ${cardId} is not in the exported workspace.`);
    }
    return number;
  }

  /**
   * The rule with its cards as `#12`. An old rule in the history may name a card deleted before
   * boards kept one, whose number nothing tells: it keeps its id.
   */
  inRule(rule: UnlockCondition | null): UnlockCondition | null {
    return (
      rule &&
      mapCards(rule, (cardId) => {
        const number = this.#numbers.get(cardId);
        return number === undefined ? cardId : `#${number}`;
      })
    );
  }
}

function cardsNamedIn(change: BoardChange): readonly CardAtChange[] {
  if (!("card" in change)) {
    return [];
  }
  const links = change.kind === "cardEdited" ? change.edits.prerequisites : undefined;
  return [change.card, ...(links?.added ?? []), ...(links?.removed ?? [])];
}

function toExportedChange(change: BoardChange, refs: CardNumbers): ExportedChange {
  if (change.kind === "cardEdited") {
    return { ...change, card: withoutId(change.card), edits: toExportedEdits(change.edits, refs) };
  }
  return "card" in change ? { ...change, card: withoutId(change.card) } : change;
}

function toExportedEdits(edits: CardEdits, refs: CardNumbers): ExportedCardEdits {
  const { unlockCondition, prerequisites, ...others } = edits;
  return {
    ...others,
    ...(unlockCondition && {
      unlockCondition: {
        from: refs.inRule(unlockCondition.from),
        to: refs.inRule(unlockCondition.to),
      },
    }),
    ...(prerequisites && { prerequisites: withoutIds(prerequisites) }),
  };
}

function withoutIds({ added, removed }: SetChange<CardAtChange>) {
  return { added: added.map(withoutId), removed: removed.map(withoutId) };
}

function withoutId({ number, title }: CardAtChange) {
  return { number, title };
}

function toLabel({ name, color }: Pick<WorkspaceContents["tags"][number], "name" | "color">) {
  return { name, color };
}
