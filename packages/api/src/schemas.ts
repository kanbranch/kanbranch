import { z } from "@hono/zod-openapi";
import {
  AGENT_ROLES,
  CARD_SCALES,
  type CardScale,
  COLUMN_CATEGORIES,
  DEFAULT_BOARD_COLUMNS,
  type Dependency,
  guardedArray,
  LEVEL_COLORS,
  LOCK_POLICIES,
  MAX_PRESET_COLUMNS,
  TAG_NAME_MAX_LENGTH,
  tagNameProblem,
  type UnlockCondition,
  unlockConditionSchema,
  WORKSPACE_ROLES,
} from "@kanbranch/core";
import { cardRevision } from "./card-revision";
import type { AgentRow } from "./store/agents";
import type { ApiTokenRow } from "./store/api-tokens";
import type { AuthorRow } from "./store/authors";
import type { BoardContents, BoardRow, BoardSummaryRow } from "./store/boards";
import type { ViewedCardRow } from "./store/card-places";
import type { WorkspaceCardRow } from "./store/cards";
import type { ColumnRow } from "./store/columns";
import type { DeletedCardRow } from "./store/deleted-cards";
import type { HistoryEntryRow } from "./store/history";
import type { InvitationRow } from "./store/invitations";
import type { MemberRow } from "./store/members";
import type { PreferenceRow } from "./store/preferences";
import type { SavedTreeRow } from "./store/saved-trees";
import type { BoardScales, LevelRow, ScaleWithLevels } from "./store/scales";
import type { TagRow } from "./store/tags";
import type { MemberWorkspaceRow } from "./store/workspaces";

// Request and response shapes shared by the route groups, plus row-to-response mapping.

export const nameSchema = z.string().trim().min(1).max(200);
export const titleSchema = z.string().trim().min(1).max(500);
export const descriptionSchema = z.string().max(20_000);
export const categorySchema = z.enum(COLUMN_CATEGORIES);
export const lockPolicySchema = z.enum(LOCK_POLICIES).openapi({
  description:
    "What happens when a locked card is moved to a later category: `block` refuses the move, `warn` makes it and adds a warning.",
});
export const beforeIdSchema = z.uuid().optional().openapi({
  description: "Place the item right before this sibling. Leave out to place it last.",
});

/** Name of the OpenAPI component documenting unlock conditions; registered in `createApp`. */
export const UNLOCK_CONDITION_COMPONENT = "UnlockCondition";

/**
 * A card's unlock rule, or null for the default rule. Validated by core's depth-limited
 * schema, so hostile nesting is rejected cheaply, and documented as a reference to the
 * recursive component, which keeps the OpenAPI document small.
 */
export const unlockConditionField = z
  .custom<UnlockCondition | null>()
  .superRefine((value, context) => {
    if (value === null) {
      return;
    }
    const result = unlockConditionSchema.safeParse(value);
    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({ code: "custom", message: issue.message, path: issue.path });
      }
    }
  })
  .openapi({
    type: ["object", "null"],
    anyOf: [{ $ref: `#/components/schemas/${UNLOCK_CONDITION_COMPONENT}` }, { type: "null" }],
  });

/** Required JSON request body, for `createRoute({ request: { body } })`. */
export function jsonBody<Schema extends z.ZodType>(schema: Schema) {
  return { required: true, content: { "application/json": { schema } } } as const;
}

/** JSON response entry, for `createRoute({ responses })`. */
export function jsonResponse<Schema extends z.ZodType>(description: string, schema: Schema) {
  return { description, content: { "application/json": { schema } } } as const;
}

/** Refinement for PATCH bodies, which must change something. */
export function hasAnyField(body: Record<string, unknown>): boolean {
  return Object.values(body).some((value) => value !== undefined);
}
export const EMPTY_PATCH_MESSAGE = "Provide at least one field to change.";

const timestamps = {
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES).openapi("WorkspaceRole", {
  description:
    "A member's role in a workspace. `owner`: everything, including deleting the workspace. `admin`: everything else, including renaming it. `member`: works on its boards.",
});

export const columnPresetSchema = z
  .object({ name: z.string(), category: categorySchema })
  .openapi("ColumnPreset", { description: "A column new boards start with." });

/** The columns new boards of a workspace start with, as a request sets them. */
export const newBoardColumnsSchema = z
  .array(z.strictObject({ name: nameSchema, category: categorySchema }))
  .min(1)
  .max(MAX_PRESET_COLUMNS)
  .nullable()
  .openapi({
    description: `The columns its new boards start with, in order, at most ${MAX_PRESET_COLUMNS}. Null brings back the default ones.`,
  });

export const workspaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    description: z.string().openapi({
      description: "Markdown about the workspace, shown above its boards. Empty when it has none.",
    }),
    role: workspaceRoleSchema,
    ...timestamps,
    lastActivityAt: z.iso.datetime().openapi({
      description:
        "When it or anything in it last changed: its boards and what they hold, its tags, its levels and its members.",
    }),
    newBoardColumns: z.array(columnPresetSchema).openapi({
      description:
        "The columns its new boards start with, in order: its own, or the default ones when it has none.",
    }),
  })
  .openapi("Workspace", { description: "A workspace you are a member of, with your role in it." });

export const memberSchema = z
  .object({
    userId: z.uuid(),
    name: z.string(),
    email: z.email(),
    role: workspaceRoleSchema,
    joinedAt: z.iso.datetime(),
  })
  .openapi("Member", { description: "Someone who can use a workspace, and their role in it." });

export const agentRoleSchema = z.enum(AGENT_ROLES).openapi("AgentRole", {
  description: "The roles an agent may hold. Owners are always people.",
});

export const contributorSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    kind: z.enum(["person", "agent"]),
  })
  .openapi("Contributor", { description: "A person or agent who added or changed something." });

export const invitationSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    role: workspaceRoleSchema.openapi({ description: "The role they get once they join." }),
    createdBy: contributorSchema.optional().openapi({
      description: "Who sent it last. Left out when their account is gone.",
    }),
    sentAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .openapi("Invitation", {
    description:
      "Someone invited to a workspace by email. They become a member once an account confirms it.",
  });

export const apiTokenSchema = z
  .object({
    id: z.uuid(),
    hint: z
      .string()
      .openapi({ description: "The token's first characters, to tell tokens apart." }),
    createdBy: contributorSchema.optional().openapi({
      description: "Who issued it, and so saw the token. Left out when that isn't known.",
    }),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable().openapi({
      description: "Null until the token is first used. Updated at most once a minute.",
    }),
    expiresAt: z.iso.datetime().nullable().openapi({
      description: "When the token stops working, or null if it never does.",
    }),
  })
  .openapi("ApiToken", { description: "An agent's API token, without the token itself." });

export const issuedApiTokenSchema = apiTokenSchema
  .extend({
    secret: z.string().openapi({
      description:
        "The token. Send it as `Authorization: Bearer <secret>`. Only this response shows it; it can't be read again.",
    }),
  })
  .openapi("IssuedApiToken");

export const agentSchema = z
  .object({
    id: z.uuid().openapi({ description: "The agent's user id, which acts in the workspace." }),
    workspaceId: z.uuid(),
    name: z.string(),
    role: workspaceRoleSchema,
    createdBy: contributorSchema.optional().openapi({
      description: "Who made it, a member still or not. Left out when their account is gone.",
    }),
    createdAt: z.iso.datetime(),
    tokens: z.array(apiTokenSchema).openapi({ description: "Oldest first." }),
  })
  .openapi("Agent", {
    description:
      "A service account for software, such as an AI agent. It belongs to one workspace, holds a role there like a person, and calls the API with its tokens. Agents are never owners.",
  });

export const createdAgentSchema = z
  .object({ agent: agentSchema, token: issuedApiTokenSchema })
  .openapi("CreatedAgent");

export const boardSchema = z
  .object({
    id: z.uuid(),
    workspaceId: z.uuid(),
    name: z.string(),
    lockPolicy: lockPolicySchema,
    ...timestamps,
    lastActivityAt: z.iso.datetime().openapi({
      description:
        "When it or anything on it last changed: its columns, its cards with their links and tags, and its levels.",
    }),
  })
  .openapi("Board");

export const boardSummarySchema = boardSchema
  .extend({
    columnCount: z.int().nonnegative(),
    cardCount: z.int().nonnegative(),
    doneCardCount: z.int().nonnegative().openapi({
      description: "Cards in columns of the `done` category.",
    }),
  })
  .openapi("BoardSummary");

export const columnSchema = z
  .object({
    id: z.uuid(),
    boardId: z.uuid(),
    name: z.string(),
    category: categorySchema,
    position: z.string().openapi({ description: "Sort key. Order columns by it, byte-wise." }),
    ...timestamps,
  })
  .openapi("Column");

export const cardScaleSchema = z.enum(CARD_SCALES).openapi("CardScale", {
  description: "What cards are rated on, each with its own ordered levels.",
});

export const levelColorSchema = z.enum(LEVEL_COLORS).openapi("LevelColor", {
  description:
    "How a level or a tag stands out, by name; each theme picks its shade. Gray is the quiet one.",
});

export const levelSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    color: levelColorSchema,
    position: z.string().openapi({ description: "Sort key within the scale, byte-wise." }),
  })
  .openapi("Level", { description: "One value of a scale, such as High for priority." });

export const levelNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .openapi({ description: "Unique in its scale, whatever its case." });

export const scaleSchema = z
  .object({
    id: z.uuid(),
    kind: cardScaleSchema,
    boardId: z.uuid().nullable().openapi({
      description:
        "The board that took this scale as its own, or null for the workspace's, which boards use until they do.",
    }),
    levels: z.array(levelSchema).openapi({ description: "Lowest first." }),
  })
  .openapi("Scale");

export const tagSchema = z
  .object({ id: z.uuid(), name: z.string(), color: levelColorSchema })
  .openapi("Tag", { description: "A free label for cards, shared by a workspace's boards." });

export const tagNameSchema = z
  .string()
  .trim()
  .superRefine((name, context) => {
    const problem = tagNameProblem(name);
    if (problem !== undefined) {
      context.addIssue({ code: "custom", message: problem });
    }
  })
  .openapi({
    description: "Unique in its workspace, whatever its case. Without commas.",
    maxLength: TAG_NAME_MAX_LENGTH,
  });

/** A card's tags in a request: tag ids of its workspace, replacing those it has. */
export const tagIdsField = z
  .array(z.uuid())
  .max(50)
  .refine((ids) => new Set(ids).size === ids.length, "Name each tag once.")
  .optional()
  .openapi({
    description: "Tags of the card's workspace, replacing those it has; [] for none.",
  });

export const preferenceSchema = z
  .object({
    name: z.string(),
    workspaceId: z.uuid().nullable(),
    boardId: z.uuid().nullable(),
    value: z.string(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("Preference", {
    description:
      "Something the viewer chose for how they see things, kept on their account so it follows them between devices: the account's own (no `workspaceId`), or about a workspace or a board of it. Its `value` is text the client reads.",
  });

/** A card's prerequisites in a request: cards of its board, replacing those it requires. */
export const prerequisiteIdsField = z
  .array(z.uuid())
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, "Name each card once.")
  .optional()
  .openapi({
    description:
      "Cards of its board the card is to require, replacing those it requires; [] for none.",
  });

/** The card fields holding a level of each scale. */
export const LEVEL_FIELDS = {
  priority: "priorityId",
  complexity: "complexityId",
} as const satisfies Record<CardScale, string>;

/** A card's level of one scale in a request: a level id, or null for none. */
function levelField(kind: CardScale) {
  return z
    .uuid()
    .nullable()
    .optional()
    .openapi({
      description: `A level of the ${kind} scale the card's board uses, or null for none.`,
    });
}

export const cardLevelsSchema = {
  priorityId: levelField("priority"),
  complexityId: levelField("complexity"),
} satisfies Record<(typeof LEVEL_FIELDS)[CardScale], z.ZodType>;

/** How far from the tree's origin a card may go, in its pixels. */
const MAX_TREE_COORDINATE = 1_000_000;
const treeCoordinate = z.int().min(-MAX_TREE_COORDINATE).max(MAX_TREE_COORDINATE);

export const treeSpotSchema = z.object({ x: treeCoordinate, y: treeCoordinate }).nullable();

export const cardTreeSpotSchema = z
  .strictObject({
    cardId: z.uuid(),
    spot: treeSpotSchema.openapi({ description: "Null lets the tree place the card itself." }),
  })
  .openapi("CardTreeSpot");

/** The most groups a tree has, so what an account keeps stays small. */
export const MAX_TREE_GROUPS = 50;
const MAX_GROUP_COLORS = 20;
const treeLength = z.int().positive().max(MAX_TREE_COORDINATE);

const treeGroupSchema = z
  .strictObject({
    id: z.string().min(1).max(64).openapi({
      description: "Chosen by the client, unique among the arrangement's groups.",
    }),
    name: nameSchema,
    x: treeCoordinate,
    y: treeCoordinate,
    width: treeLength,
    height: treeLength,
    category: categorySchema.optional().openapi({ description: "Shown as a dot by its name." }),
    colors: z
      .array(levelColorSchema)
      .max(MAX_GROUP_COLORS)
      .optional()
      .openapi({ description: "Shown as dots by its name, such as the colors of tags." }),
    locked: z.boolean().optional().openapi({
      description: "Whether the viewer keeps it, and the cards in it, from being moved or resized.",
    }),
  })
  .openapi("TreeGroup", {
    description:
      "A named box around cards in the tree view: its top left corner and its size, in pixels at full size.",
  });

/** What an arrangement of a board's tree saved under a name holds. */
export const savedTreeFields = {
  name: nameSchema.openapi({
    description: "Unique among your arrangements of the board, whatever its case.",
  }),
  spots: z.record(z.uuid(), z.object({ x: treeCoordinate, y: treeCoordinate })).openapi({
    description:
      "Where each card goes, by card id: the top left corner of its place, in pixels at full size. May name cards deleted since.",
  }),
  groups: z
    .array(treeGroupSchema)
    .max(MAX_TREE_GROUPS)
    .refine(
      (groups) => new Set(groups.map(({ id }) => id)).size === groups.length,
      "Must give each group an id of its own.",
    ),
};

export const savedTreeSchema = z
  .object({ id: z.uuid(), boardId: z.uuid(), ...savedTreeFields, ...timestamps })
  .openapi("SavedTree");

export const cardSchema = z
  .object({
    id: z.uuid(),
    number: z.int().positive().openapi({
      description:
        "What people call the card, shown as #12: unique in its workspace, counted from 1 in the order cards were made. A deleted card's number is not given again.",
    }),
    boardId: z.uuid(),
    columnId: z.uuid(),
    title: z.string(),
    description: z.string(),
    position: z.string().nullable().openapi({
      description:
        "Its place in your own order of its column, a sort key compared byte-wise, or null while you haven't placed it since it came into the column. Each person and agent orders columns for themselves; you see the cards you haven't placed first, newest `arrivedAt` first, then the others by `position`, as boards list them.",
    }),
    arrivedAt: z.iso.datetime().openapi({
      description: "When it came into its column: added, moved from another or restored.",
    }),
    unlockCondition: unlockConditionField.openapi({
      description: "Custom unlock rule. Null means every prerequisite must be done.",
    }),
    locked: z.boolean().openapi({ description: "Whether the unlock rule is currently unmet." }),
    revision: z.string().openapi({
      description:
        'Changes whenever its title, description or unlock rule does, and only then. Send it back as `If-Match: "<revision>"` when editing them, so a change saved since you read the card is not overwritten.',
    }),
    priorityId: z.uuid().nullable().openapi({
      description: "A level of the priority scale its board uses, or null for none.",
    }),
    complexityId: z.uuid().nullable().openapi({
      description: "A level of the complexity scale its board uses, or null for none.",
    }),
    tagIds: z.array(z.uuid()).openapi({
      description: "Its tags, of its workspace's, by name. Its board lists them in `tags`.",
    }),
    treeSpot: treeSpotSchema.openapi({
      description:
        "The top left corner of the place you gave it in the tree view, in pixels at full size, or null while the tree places it itself. Each person and agent places cards for themselves.",
    }),
    createdBy: z.uuid().nullable().openapi({
      description:
        "The person or agent who added it, whom its board lists in `contributors`. Null when unknown, such as for cards added before this was kept, or when they were deleted.",
    }),
    updatedBy: z.uuid().nullable().openapi({
      description:
        "Who made the change `updatedAt` tells of, whom its board lists in `contributors`. Null when unknown.",
    }),
    ...timestamps,
  })
  .openapi("Card");

export const workspaceCardSchema = cardSchema
  .pick({
    id: true,
    number: true,
    boardId: true,
    columnId: true,
    title: true,
    description: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({ boardName: z.string(), columnName: z.string(), category: categorySchema })
  .openapi("WorkspaceCard");

export const WARNING_CODES = ["movedWhileLocked"] as const;

/** Something a request did that the client may want to point out to the user. */
export const warningSchema = z
  .object({ code: z.enum(WARNING_CODES), message: z.string() })
  .openapi("Warning");

export const movedCardSchema = cardSchema
  .extend({ warnings: z.array(warningSchema).openapi({ description: "Empty when all is well." }) })
  .openapi("MovedCard");

export const restoredCardSchema = cardSchema
  .extend({
    lost: z
      .object({
        column: z.boolean().openapi({ description: "Its column is gone, so it is in another." }),
        priority: z.boolean(),
        complexity: z.boolean(),
        tags: z.int().openapi({ description: "How many of its tags are gone." }),
        prerequisiteIds: z.array(z.uuid()).openapi({
          description:
            "Cards it required and no longer does: deleted since, or closing a cycle now.",
        }),
        dependentIds: z.array(z.uuid()).openapi({
          description: "Cards that required it and no longer do, for the same reasons.",
        }),
      })
      .openapi({ description: "What it had when it was deleted and did not get back." }),
  })
  .openapi("RestoredCard");

export const deletedCardSchema = z
  .object({
    id: z.uuid(),
    number: z.int().positive(),
    boardId: z.uuid(),
    title: z.string(),
    deletedAt: z.iso.datetime(),
  })
  .openapi("DeletedCard", {
    description: "A deleted card its board still keeps, which can be restored.",
  });

export const updatedColumnSchema = columnSchema
  .extend({ warnings: z.array(warningSchema).openapi({ description: "Empty when all is well." }) })
  .openapi("UpdatedColumn");

export const dependencySchema = z
  .object({
    prerequisiteId: z.uuid(),
    dependentId: z.uuid().openapi({ description: "The card that requires the prerequisite." }),
  })
  .openapi("Dependency");

const cardAtChangeSchema = z
  .object({ id: z.uuid(), number: z.int().positive(), title: z.string() })
  .openapi("CardAtChange", {
    description: "A card as a change found it, with its title then.",
  });

function valueChangeOf<Value extends z.ZodType>(value: Value) {
  return z.object({ from: value, to: value });
}

function setChangeOf<Item extends z.ZodType>(item: Item) {
  return z.object({ added: guardedArray(item).readonly(), removed: guardedArray(item).readonly() });
}

const levelNameChange = valueChangeOf(z.string().nullable()).optional().openapi({
  description: "Level names, null for none.",
});

/** What an edit changed on a card, with the cards it links as `card` describes them. */
export function cardEditsSchemaOf<Card extends z.ZodType>(card: Card) {
  return z.object({
    title: valueChangeOf(z.string()).optional(),
    description: valueChangeOf(z.string()).optional(),
    unlockCondition: valueChangeOf(unlockConditionField).optional(),
    priority: levelNameChange,
    complexity: levelNameChange,
    tags: setChangeOf(z.string()).optional().openapi({ description: "Tag names." }),
    prerequisites: setChangeOf(card).optional(),
  });
}

/** A change to a board, with the card it is about as `card` describes it. */
export function boardChangeSchemaOf<Card extends z.ZodType, Edits extends z.ZodType>(
  card: Card,
  edits: Edits,
) {
  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("cardAdded"), card, column: z.string() }),
    z.object({ kind: z.literal("cardEdited"), card, edits }),
    z.object({
      kind: z.literal("cardMoved"),
      card,
      from: z.string(),
      to: z.string(),
    }),
    z.object({ kind: z.literal("cardDeleted"), card }),
    z.object({ kind: z.literal("cardRestored"), card, column: z.string() }),
    z.object({ kind: z.literal("columnAdded"), column: z.string(), category: categorySchema }),
    z.object({
      kind: z.literal("columnEdited"),
      column: z.string(),
      name: valueChangeOf(z.string()).optional(),
      category: valueChangeOf(categorySchema).optional(),
    }),
    z.object({ kind: z.literal("columnDeleted"), column: z.string() }),
    z.object({ kind: z.literal("columnRestored"), column: z.string() }),
    z.object({
      kind: z.literal("boardEdited"),
      name: valueChangeOf(z.string()).optional(),
      lockPolicy: valueChangeOf(lockPolicySchema).optional(),
    }),
    z.object({
      kind: z.literal("boardLevelsChanged"),
      scale: cardScaleSchema,
      own: z.boolean().openapi({
        description:
          "True when the board got levels of its own, false when it went back to its workspace's.",
      }),
    }),
    z.object({ kind: z.literal("levelAdded"), scale: cardScaleSchema, level: z.string() }),
    z.object({
      kind: z.literal("levelEdited"),
      scale: cardScaleSchema,
      level: z.string(),
      name: valueChangeOf(z.string()).optional(),
      color: valueChangeOf(levelColorSchema).optional(),
    }),
    z.object({
      kind: z.literal("levelMoved"),
      scale: cardScaleSchema,
      level: z.string(),
      before: z.string().nullable().openapi({
        description: "The level right above it now, or null for the highest.",
      }),
    }),
    z.object({
      kind: z.literal("levelDeleted"),
      scale: cardScaleSchema,
      level: z.string(),
      own: z.boolean().openapi({
        description: "Whether it was the board's own level, not its workspace's.",
      }),
      cardCount: z.int().nonnegative().openapi({
        description: "How many of the board's cards were rated with it.",
      }),
      cardsMovedTo: z.string().nullable().openapi({
        description: "The level those cards are rated with now, or null for none.",
      }),
    }),
    z.object({
      kind: z.literal("levelRestored"),
      scale: cardScaleSchema,
      level: z.string(),
      cardCount: z.int().nonnegative().openapi({
        description: "How many of the board's cards are rated with it again.",
      }),
    }),
    z.object({
      kind: z.literal("tagDeleted"),
      tag: z.string(),
      cardCount: z.int().positive().openapi({
        description: "How many of the board's cards had it.",
      }),
    }),
  ]);
}

export const boardChangeSchema = boardChangeSchemaOf(
  cardAtChangeSchema,
  cardEditsSchemaOf(cardAtChangeSchema).openapi("CardEdits", {
    description: "What an edit changed on a card, each part left out when it stayed as it was.",
  }),
).openapi("BoardChange", {
  description:
    "A change to a board, with names as they were then, so it reads the same after later renames and deletions. Columns, levels and tags go by name.",
});

export const historyEntrySchema = z
  .object({
    id: z.uuid(),
    at: z.iso.datetime(),
    actor: contributorSchema.optional(),
    change: boardChangeSchema,
    restorable: z.boolean().openapi({
      description:
        "Whether the change deleted a card that `POST /cards/{cardId}/restore` can still put back. Only a card's last delete says so.",
    }),
  })
  .openapi("HistoryEntry", {
    description:
      "A change to a board, and who made it: `actor`, left out when their account is gone.",
  });

export const boardDetailSchema = boardSchema
  .extend({
    columns: z.array(columnSchema).openapi({ description: "In display order." }),
    cards: z.array(cardSchema).openapi({ description: "Grouped by column, in display order." }),
    dependencies: z.array(dependencySchema).openapi({ description: "Oldest first." }),
    scales: z.object({ priority: scaleSchema, complexity: scaleSchema }).openapi({
      description:
        "The scales its cards are rated on: for each kind, the board's own, or its workspace's.",
    }),
    tags: z.array(tagSchema).openapi({
      description: "Its workspace's tags, which its cards may have, by name.",
    }),
    contributors: z.array(contributorSchema).openapi({
      description:
        "Everyone its cards' `createdBy` and `updatedBy` name, by name, members of its workspace or not.",
    }),
  })
  .openapi("BoardDetail");

export function listOf<Item extends z.ZodType>(item: Item) {
  return z.object({ items: z.array(item) });
}

export type WorkspaceResponse = z.infer<typeof workspaceSchema>;
export type MemberResponse = z.infer<typeof memberSchema>;
export type ApiTokenResponse = z.infer<typeof apiTokenSchema>;
export type IssuedApiTokenResponse = z.infer<typeof issuedApiTokenSchema>;
export type AgentResponse = z.infer<typeof agentSchema>;
export type BoardResponse = z.infer<typeof boardSchema>;
export type BoardSummaryResponse = z.infer<typeof boardSummarySchema>;
export type ColumnResponse = z.infer<typeof columnSchema>;
export type CardResponse = z.infer<typeof cardSchema>;
export type WorkspaceCardResponse = z.infer<typeof workspaceCardSchema>;
export type LevelResponse = z.infer<typeof levelSchema>;
export type ScaleResponse = z.infer<typeof scaleSchema>;
export type TagResponse = z.infer<typeof tagSchema>;
export type SavedTreeResponse = z.infer<typeof savedTreeSchema>;
export type PreferenceResponse = z.infer<typeof preferenceSchema>;
export type Warning = z.infer<typeof warningSchema>;
export type DependencyResponse = z.infer<typeof dependencySchema>;
export type BoardDetailResponse = z.infer<typeof boardDetailSchema>;
export type ContributorResponse = z.infer<typeof contributorSchema>;
export type DeletedCardResponse = z.infer<typeof deletedCardSchema>;
export type HistoryEntryResponse = z.infer<typeof historyEntrySchema>;

function timestampsOf(row: { createdAt: Date; updatedAt: Date }) {
  return { createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export function toWorkspace(row: MemberWorkspaceRow): WorkspaceResponse {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    role: row.role,
    ...timestampsOf(row),
    lastActivityAt: row.lastActivityAt.toISOString(),
    newBoardColumns: (row.newBoardColumns ?? DEFAULT_BOARD_COLUMNS).map(({ name, category }) => ({
      name,
      category,
    })),
  };
}

export function toMember(row: MemberRow): MemberResponse {
  return {
    userId: row.userId,
    name: row.name,
    email: row.email,
    role: row.role,
    joinedAt: row.createdAt.toISOString(),
  };
}

export function toInvitation(
  row: InvitationRow,
  authors: Authors,
): z.infer<typeof invitationSchema> {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    ...creatorOf(row, authors),
    sentAt: row.sentAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

/** Those `createdBy` names in the rows to show, by id. */
type Authors = ReadonlyMap<string, AuthorRow>;

function creatorOf(
  { createdBy }: { readonly createdBy: string | null },
  authors: Authors,
): { createdBy?: ContributorResponse } {
  const author = createdBy === null ? undefined : authors.get(createdBy);
  return author === undefined ? {} : { createdBy: toContributor(author) };
}

export function toApiToken(row: ApiTokenRow, authors: Authors): ApiTokenResponse {
  return {
    id: row.id,
    hint: row.hint,
    ...creatorOf(row, authors),
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}

export function toAgent(
  row: AgentRow,
  tokens: readonly ApiTokenRow[],
  authors: Authors,
): AgentResponse {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    role: row.role,
    ...creatorOf(row, authors),
    createdAt: row.createdAt.toISOString(),
    tokens: tokens.map((token) => toApiToken(token, authors)),
  };
}

export function toBoard(row: BoardRow): BoardResponse {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    lockPolicy: row.lockPolicy,
    ...timestampsOf(row),
    lastActivityAt: row.lastActivityAt.toISOString(),
  };
}

export function toBoardSummary(row: BoardSummaryRow): BoardSummaryResponse {
  return {
    ...toBoard(row),
    columnCount: row.columnCount,
    cardCount: row.cardCount,
    doneCardCount: row.doneCardCount,
  };
}

export function toColumn(row: ColumnRow): ColumnResponse {
  return {
    id: row.id,
    boardId: row.boardId,
    name: row.name,
    category: row.category,
    position: row.position,
    ...timestampsOf(row),
  };
}

/**
 * A card as the API returns it to the person `row` is viewed by. Its lock state and its tags come
 * from its board, `tagIds` in the order of their names.
 */
export function toCard(
  row: ViewedCardRow,
  locked: boolean,
  tagIds: readonly string[],
): CardResponse {
  return {
    id: row.id,
    number: row.number,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    position: row.position,
    arrivedAt: row.arrivedAt.toISOString(),
    unlockCondition: row.unlockCondition,
    locked,
    revision: cardRevision(row),
    priorityId: row.priorityId,
    complexityId: row.complexityId,
    tagIds: [...tagIds],
    treeSpot: row.treeX === null || row.treeY === null ? null : { x: row.treeX, y: row.treeY },
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    ...timestampsOf(row),
  };
}

export function toWorkspaceCard(row: WorkspaceCardRow): WorkspaceCardResponse {
  return {
    id: row.id,
    number: row.number,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    boardName: row.boardName,
    columnName: row.columnName,
    category: row.category,
    ...timestampsOf(row),
  };
}

export function toSavedTree(row: SavedTreeRow): SavedTreeResponse {
  return {
    id: row.id,
    boardId: row.boardId,
    name: row.name,
    spots: row.spots,
    groups: row.groups,
    ...timestampsOf(row),
  };
}

export function toLevel(row: LevelRow): LevelResponse {
  return { id: row.id, name: row.name, color: row.color, position: row.position };
}

export function toScale(scale: ScaleWithLevels): ScaleResponse {
  return {
    id: scale.id,
    kind: scale.kind,
    boardId: scale.boardId,
    levels: scale.levels.map(toLevel),
  };
}

export function toPreference(row: PreferenceRow): PreferenceResponse {
  return {
    name: row.name,
    workspaceId: row.workspaceId,
    boardId: row.boardId,
    value: row.value,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toTag(row: TagRow): TagResponse {
  return { id: row.id, name: row.name, color: row.color };
}

export function toDependency(dependency: Dependency): DependencyResponse {
  return { prerequisiteId: dependency.prerequisite, dependentId: dependency.dependent };
}

/** What a board's details hold beside the board itself. */
export interface BoardDetailParts {
  readonly contents: BoardContents;
  /** The ids of its locked cards. */
  readonly locked: ReadonlySet<string>;
  readonly scales: BoardScales;
  /** Its workspace's tags. */
  readonly tags: readonly TagRow[];
  readonly contributors: readonly AuthorRow[];
}

export function toBoardDetail(
  board: BoardRow,
  { contents, locked, scales, tags, contributors }: BoardDetailParts,
): BoardDetailResponse {
  return {
    ...toBoard(board),
    columns: contents.columns.map(toColumn),
    cards: contents.cards.map((card) =>
      toCard(card, locked.has(card.id), contents.tagIdsByCard.get(card.id) ?? []),
    ),
    dependencies: contents.dependencies.map(toDependency),
    scales: { priority: toScale(scales.priority), complexity: toScale(scales.complexity) },
    tags: tags.map(toTag),
    contributors: contributors.map(toContributor),
  };
}

function toContributor({ id, name, isAgent }: AuthorRow): ContributorResponse {
  return { id, name, kind: isAgent ? "agent" : "person" };
}

export function toDeletedCard(row: DeletedCardRow): DeletedCardResponse {
  return {
    id: row.cardId,
    number: row.number,
    boardId: row.boardId,
    title: row.contents.title,
    deletedAt: row.deletedAt.toISOString(),
  };
}

export function toHistoryEntry(row: HistoryEntryRow): HistoryEntryResponse {
  return {
    id: row.id,
    at: row.createdAt.toISOString(),
    ...(row.actor !== null && { actor: toContributor(row.actor) }),
    change: row.change,
    restorable: row.restorable,
  };
}
