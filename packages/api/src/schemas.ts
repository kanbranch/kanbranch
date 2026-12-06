import { z } from "@hono/zod-openapi";
import {
  COLUMN_CATEGORIES,
  type Dependency,
  LOCK_POLICIES,
  type UnlockCondition,
  unlockConditionSchema,
  WORKSPACE_ROLES,
} from "@kanbranch/core";
import type { BoardContents, BoardRow } from "./store/boards";
import type { CardRow } from "./store/cards";
import type { ColumnRow } from "./store/columns";
import type { MemberRow } from "./store/members";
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

export const workspaceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    role: workspaceRoleSchema,
    ...timestamps,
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

export const boardSchema = z
  .object({
    id: z.uuid(),
    workspaceId: z.uuid(),
    name: z.string(),
    lockPolicy: lockPolicySchema,
    ...timestamps,
  })
  .openapi("Board");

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

export const cardSchema = z
  .object({
    id: z.uuid(),
    boardId: z.uuid(),
    columnId: z.uuid(),
    title: z.string(),
    description: z.string(),
    position: z.string().openapi({ description: "Sort key within the column, byte-wise." }),
    unlockCondition: unlockConditionField.openapi({
      description: "Custom unlock rule. Null means every prerequisite must be done.",
    }),
    locked: z.boolean().openapi({ description: "Whether the unlock rule is currently unmet." }),
    ...timestamps,
  })
  .openapi("Card");

export const WARNING_CODES = ["movedWhileLocked"] as const;

/** Something a request did that the client may want to point out to the user. */
export const warningSchema = z
  .object({ code: z.enum(WARNING_CODES), message: z.string() })
  .openapi("Warning");

export const movedCardSchema = cardSchema
  .extend({ warnings: z.array(warningSchema).openapi({ description: "Empty when all is well." }) })
  .openapi("MovedCard");

export const dependencySchema = z
  .object({
    prerequisiteId: z.uuid(),
    dependentId: z.uuid().openapi({ description: "The card that requires the prerequisite." }),
  })
  .openapi("Dependency");

export const boardDetailSchema = boardSchema
  .extend({
    columns: z.array(columnSchema).openapi({ description: "In display order." }),
    cards: z.array(cardSchema).openapi({ description: "Grouped by column, in display order." }),
    dependencies: z.array(dependencySchema).openapi({ description: "Oldest first." }),
  })
  .openapi("BoardDetail");

export function listOf<Item extends z.ZodType>(item: Item) {
  return z.object({ items: z.array(item) });
}

export type WorkspaceResponse = z.infer<typeof workspaceSchema>;
export type MemberResponse = z.infer<typeof memberSchema>;
export type BoardResponse = z.infer<typeof boardSchema>;
export type ColumnResponse = z.infer<typeof columnSchema>;
export type CardResponse = z.infer<typeof cardSchema>;
export type Warning = z.infer<typeof warningSchema>;
export type DependencyResponse = z.infer<typeof dependencySchema>;
export type BoardDetailResponse = z.infer<typeof boardDetailSchema>;

function timestampsOf(row: { createdAt: Date; updatedAt: Date }) {
  return { createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export function toWorkspace(row: MemberWorkspaceRow): WorkspaceResponse {
  return { id: row.id, name: row.name, role: row.role, ...timestampsOf(row) };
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

export function toBoard(row: BoardRow): BoardResponse {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    lockPolicy: row.lockPolicy,
    ...timestampsOf(row),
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

export function toCard(row: CardRow, locked: boolean): CardResponse {
  return {
    id: row.id,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    position: row.position,
    unlockCondition: row.unlockCondition,
    locked,
    ...timestampsOf(row),
  };
}

export function toDependency(dependency: Dependency): DependencyResponse {
  return { prerequisiteId: dependency.prerequisite, dependentId: dependency.dependent };
}

export function toBoardDetail(
  board: BoardRow,
  contents: BoardContents,
  locked: ReadonlySet<string>,
): BoardDetailResponse {
  return {
    ...toBoard(board),
    columns: contents.columns.map(toColumn),
    cards: contents.cards.map((card) => toCard(card, locked.has(card.id))),
    dependencies: contents.dependencies.map(toDependency),
  };
}
