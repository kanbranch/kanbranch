import {
  type BoardChange,
  CARD_SCALES,
  type CardScale,
  COLUMN_CATEGORIES,
  type ColumnCategory,
  type ColumnPreset,
  DEFAULT_LOCK_POLICY,
  LEVEL_COLORS,
  type LevelColor,
  LOCK_POLICIES,
  type UnlockCondition,
  WORKSPACE_ROLES,
} from "@kanbranch/core";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Every workspace table carries workspace_id, and composite foreign keys make the database
// itself refuse rows that mix workspaces or boards, e.g. a dependency between cards of two
// boards. Only Better Auth's tables (users, sessions, accounts, verifications) belong to no
// workspace, and the preferences of an account itself.

/** Fractional-index sort key. "C" collation sorts byte-wise, the same as JavaScript does. */
const sortKey = customType<{ data: string }>({
  dataType() {
    return 'text COLLATE "C"';
  },
});

/** Time-ordered UUIDs index better than random ones and still hide row counts. */
const id = () => uuid("id").primaryKey().default(sql`uuidv7()`);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/**
 * When the row or anything in it last changed, for lists sorted by activity. Database triggers
 * keep it (migration 0019), so writes from anywhere count, deletions included.
 */
const lastActivityAt = () =>
  timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow();

export const columnCategory = pgEnum("column_category", COLUMN_CATEGORIES);

export const lockPolicy = pgEnum("lock_policy", LOCK_POLICIES);

export const workspaceRole = pgEnum("workspace_role", WORKSPACE_ROLES);

export const cardScale = pgEnum("card_scale", CARD_SCALES);

export const levelColor = pgEnum("level_color", LEVEL_COLORS);

// Better Auth's tables. Property names are the field names Better Auth uses.

export const users = pgTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    /** Stored lowercase by Better Auth. */
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [unique("users_email_unique").on(table.email)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("sessions_token_unique").on(table.token),
    index("sessions_user_idx").on(table.userId),
  ],
);

/** Ways to sign in: a password (provider `credential`) or an identity provider's account. */
export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    /** Password hash, for the `credential` provider. */
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("accounts_provider_account_unique").on(table.providerId, table.accountId),
    index("accounts_user_idx").on(table.userId),
  ],
);

/** Short-lived values such as email verification and password reset tokens. */
export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const workspaces = pgTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  /** Markdown shown on the workspace's page, above its boards. */
  description: text("description").notNull().default(""),
  /** The columns its new boards start with, in order; null for core's `DEFAULT_BOARD_COLUMNS`. */
  newBoardColumns: jsonb("new_board_columns").$type<readonly ColumnPreset[]>(),
  /** The number its newest card got. Cards count from 1, and a deleted card's number stays used. */
  lastCardNumber: integer("last_card_number").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  /** Its own changes, its boards', its tags', its levels' and its members'. */
  lastActivityAt: lastActivityAt(),
});

/** Who may use a workspace, and with which role. */
export const workspaceMembers = pgTable(
  "workspace_members",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("workspace_members_workspace_user_unique").on(table.workspaceId, table.userId),
    index("workspace_members_user_idx").on(table.userId),
  ],
);

/**
 * People invited to a workspace by an email no account has confirmed yet. Whoever confirms it
 * becomes a member, which deletes the invitation.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** In lower case, as accounts' are. */
    email: text("email").notNull(),
    role: workspaceRole("role").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    /** When it was last sent. */
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    /** From when it no longer lets anyone in. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    unique("invitations_workspace_email_unique").on(table.workspaceId, table.email),
    index("invitations_email_idx").on(table.email),
  ],
);

/**
 * Service accounts: users that act for software through API tokens, each a member of the one
 * workspace that made it. Deleting the user deletes the agent; nothing else deletes the user.
 */
export const agents = pgTable(
  "agents",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      name: "agents_member_fk",
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete("cascade"),
    unique("agents_user_workspace_unique").on(table.userId, table.workspaceId),
    index("agents_workspace_idx").on(table.workspaceId),
  ],
);

/**
 * The names a workspace's imported cards and history came with: users nobody can sign in as,
 * belonging to nothing else, so that whatever names an author reads the same for them. They are
 * never matched to accounts here, which may share a name with someone else.
 */
export const importedAuthors = pgTable(
  "imported_authors",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Whether it was an agent where the workspace came from. */
    isAgent: boolean("is_agent").notNull(),
  },
  (table) => [index("imported_authors_workspace_idx").on(table.workspaceId)],
);

/** Bearer tokens agents call the API with. Only a hash is kept; the token is shown once. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull(),
    agentId: uuid("agent_id").notNull(),
    /** SHA-256 of the token, hex. Tokens are random enough that a slow hash adds nothing. */
    tokenHash: text("token_hash").notNull(),
    /** The token's first characters, to tell tokens apart. */
    hint: text("hint").notNull(),
    /** Who issued it, and so saw its secret. */
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** When the token stops working; null for never. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      name: "api_tokens_agent_fk",
      columns: [table.agentId, table.workspaceId],
      foreignColumns: [agents.userId, agents.workspaceId],
    }).onDelete("cascade"),
    unique("api_tokens_hash_unique").on(table.tokenHash),
    index("api_tokens_agent_idx").on(table.agentId),
  ],
);

export const boards = pgTable(
  "boards",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    lockPolicy: lockPolicy("lock_policy").notNull().default(DEFAULT_LOCK_POLICY),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Its own changes, its columns', its cards' with their links and tags, and its levels'. */
    lastActivityAt: lastActivityAt(),
  },
  (table) => [
    unique("boards_id_workspace_unique").on(table.id, table.workspaceId),
    index("boards_workspace_idx").on(table.workspaceId),
  ],
);

/**
 * The ordered levels cards are rated on for one kind, such as priority. A workspace has one
 * scale per kind (no board), which its boards use until a board takes its own.
 */
export const scales = pgTable(
  "scales",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Null for the workspace's own scale. */
    boardId: uuid("board_id"),
    kind: cardScale("kind").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    // Checked only for boards' scales: a null board_id skips the key.
    foreignKey({
      name: "scales_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    // One per kind for the workspace and for each board.
    unique("scales_owner_kind_unique")
      .on(table.workspaceId, table.boardId, table.kind)
      .nullsNotDistinct(),
    unique("scales_id_workspace_unique").on(table.id, table.workspaceId),
  ],
);

/** A scale's levels, ordered lowest first by position. */
export const scaleLevels = pgTable(
  "scale_levels",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull(),
    scaleId: uuid("scale_id").notNull(),
    name: text("name").notNull(),
    position: sortKey("position").notNull(),
    color: levelColor("color").notNull().default("gray"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "scale_levels_scale_fk",
      columns: [table.scaleId, table.workspaceId],
      foreignColumns: [scales.id, scales.workspaceId],
    }).onDelete("cascade"),
    unique("scale_levels_id_workspace_unique").on(table.id, table.workspaceId),
    // Equal keys would make the order ambiguous. Also serves lookups by scale.
    unique("scale_levels_position_unique").on(table.scaleId, table.position),
    // Boards going back to their workspace's levels keep cards' values by name.
    uniqueIndex("scale_levels_name_unique").on(table.scaleId, sql`lower(${table.name})`),
  ],
);

/** Free labels for cards, which a workspace's boards share. Anyone in the workspace makes them. */
export const tags = pgTable(
  "tags",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: levelColor("color").notNull().default("gray"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    unique("tags_id_workspace_unique").on(table.id, table.workspaceId),
    uniqueIndex("tags_name_unique").on(table.workspaceId, sql`lower(${table.name})`),
  ],
);

export const boardColumns = pgTable(
  "board_columns",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    category: columnCategory("category").notNull(),
    position: sortKey("position").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "board_columns_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    unique("board_columns_id_board_unique").on(table.id, table.boardId),
    // Equal keys would make the order ambiguous. Also serves lookups by board.
    unique("board_columns_position_unique").on(table.boardId, table.position),
  ],
);

export const cards = pgTable(
  "cards",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    columnId: uuid("column_id").notNull(),
    /** What people call the card, like an issue's number: #12. Unique in its workspace. */
    number: integer("number").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    /**
     * When the card came into its column: added, moved from another or restored. People who
     * haven't placed it in their own order of the column see it first, newest first.
     */
    arrivedAt: timestamp("arrived_at", { withTimezone: true }).notNull().defaultNow(),
    /** Custom unlock rule; null means every prerequisite must be done. */
    unlockCondition: jsonb("unlock_condition").$type<UnlockCondition>(),
    /** A level of the priority scale the card's board uses, or null for none. */
    priorityId: uuid("priority_id"),
    /** A level of the complexity scale the card's board uses, or null for none. */
    complexityId: uuid("complexity_id"),
    /** The person or agent who added the card; null once they are deleted. */
    createdBy: uuid("created_by"),
    /** Who made the change that last set `updatedAt`; null once they are deleted. */
    updatedBy: uuid("updated_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "cards_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    // No cascade: a column holding cards cannot be deleted until its cards move.
    foreignKey({
      name: "cards_column_fk",
      columns: [table.columnId, table.boardId],
      foreignColumns: [boardColumns.id, boardColumns.boardId],
    }),
    // No cascade: deleting a level moves its cards to another level or to none first. The API
    // checks that a level belongs to the scale the card's board uses, which a key can't express.
    foreignKey({
      name: "cards_priority_fk",
      columns: [table.priorityId, table.workspaceId],
      foreignColumns: [scaleLevels.id, scaleLevels.workspaceId],
    }),
    foreignKey({
      name: "cards_complexity_fk",
      columns: [table.complexityId, table.workspaceId],
      foreignColumns: [scaleLevels.id, scaleLevels.workspaceId],
    }),
    foreignKey({
      name: "cards_created_by_fk",
      columns: [table.createdBy],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    foreignKey({
      name: "cards_updated_by_fk",
      columns: [table.updatedBy],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    unique("cards_id_board_unique").on(table.id, table.boardId),
    // Also serves lookups by number.
    unique("cards_workspace_number_unique").on(table.workspaceId, table.number),
    index("cards_column_idx").on(table.columnId),
    index("cards_board_idx").on(table.boardId),
    index("cards_priority_idx").on(table.priorityId),
    index("cards_complexity_idx").on(table.complexityId),
    // For deleting users, whose cards forget them.
    index("cards_created_by_idx").on(table.createdBy),
    index("cards_updated_by_idx").on(table.updatedBy),
  ],
);

/** The tags each card has. */
export const cardTags = pgTable(
  "card_tags",
  {
    workspaceId: uuid("workspace_id").notNull(),
    // The card's, so writes notify its board as other board tables do.
    boardId: uuid("board_id").notNull(),
    cardId: uuid("card_id").notNull(),
    tagId: uuid("tag_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: "card_tags_pk", columns: [table.cardId, table.tagId] }),
    foreignKey({
      name: "card_tags_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "card_tags_card_fk",
      columns: [table.cardId, table.boardId],
      foreignColumns: [cards.id, cards.boardId],
    }).onDelete("cascade"),
    foreignKey({
      name: "card_tags_tag_fk",
      columns: [table.tagId, table.workspaceId],
      foreignColumns: [tags.id, tags.workspaceId],
    }).onDelete("cascade"),
    index("card_tags_board_idx").on(table.boardId),
    index("card_tags_tag_idx").on(table.tagId),
  ],
);

/**
 * Where each person put each card, which only they see: its place in their own order of its
 * column, and in the board's tree. They go with the card, and when the person leaves its
 * workspace.
 */
export const cardPlaces = pgTable(
  "card_places",
  {
    userId: uuid("user_id").notNull(),
    cardId: uuid("card_id").notNull(),
    boardId: uuid("board_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /**
     * Its place in the person's order of its column; null when they haven't placed it since it
     * came into the column.
     */
    position: sortKey("position"),
    /** Its place in the tree, or null where the tree places it itself. */
    treeX: integer("tree_x"),
    treeY: integer("tree_y"),
  },
  (table) => [
    primaryKey({ name: "card_places_pk", columns: [table.userId, table.cardId] }),
    foreignKey({
      name: "card_places_card_fk",
      columns: [table.cardId, table.boardId],
      foreignColumns: [cards.id, cards.boardId],
    }).onDelete("cascade"),
    foreignKey({
      name: "card_places_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "card_places_member_fk",
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete("cascade"),
    check("card_places_tree_spot_whole", sql`(${table.treeX} is null) = (${table.treeY} is null)`),
    index("card_places_board_user_idx").on(table.boardId, table.userId),
    index("card_places_card_idx").on(table.cardId),
  ],
);

/** "dependent requires prerequisite" edges of a board's graph. */
export const dependencies = pgTable(
  "dependencies",
  {
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    prerequisiteId: uuid("prerequisite_id").notNull(),
    dependentId: uuid("dependent_id").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ name: "dependencies_pk", columns: [table.prerequisiteId, table.dependentId] }),
    foreignKey({
      name: "dependencies_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "dependencies_prerequisite_fk",
      columns: [table.prerequisiteId, table.boardId],
      foreignColumns: [cards.id, cards.boardId],
    }).onDelete("cascade"),
    foreignKey({
      name: "dependencies_dependent_fk",
      columns: [table.dependentId, table.boardId],
      foreignColumns: [cards.id, cards.boardId],
    }).onDelete("cascade"),
    check("dependencies_not_self", sql`${table.prerequisiteId} <> ${table.dependentId}`),
    index("dependencies_board_idx").on(table.boardId),
    index("dependencies_dependent_idx").on(table.dependentId),
  ],
);

/** Where a card or a group of cards is in the tree view, in pixels at full size. */
export interface SavedTreeSpot {
  x: number;
  y: number;
}

/** A named box around cards in the tree view. */
export interface SavedTreeGroup extends SavedTreeSpot {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Shown as dots by its name: a column category, and colors such as those of tags. */
  category?: ColumnCategory | undefined;
  colors?: LevelColor[] | undefined;
  /** Keeps it, and the cards in it, from being moved. */
  locked?: boolean | undefined;
}

/**
 * Arrangements of a board's tree that people saved under a name, for themselves: where its cards
 * went, by card id, cards deleted since included, and the groups around them. They go with the
 * board, and when the person leaves its workspace.
 */
export const savedTrees = pgTable(
  "saved_trees",
  {
    id: id(),
    userId: uuid("user_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    spots: jsonb("spots").$type<Record<string, SavedTreeSpot>>().notNull(),
    groups: jsonb("groups").$type<SavedTreeGroup[]>().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    foreignKey({
      name: "saved_trees_member_fk",
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "saved_trees_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    uniqueIndex("saved_trees_name_unique").on(
      table.userId,
      table.boardId,
      sql`lower(${table.name})`,
    ),
  ],
);

/**
 * What people choose for how they see things, kept on their account so it follows them between
 * devices, such as the order of their workspaces or the widths of a board's columns: the
 * account's own (no workspace), a workspace's or a board's, by name. Those of a workspace or its
 * boards go when its member leaves it, or when it or the board is deleted. Values are text the
 * client reads, often JSON.
 */
export const preferences = pgTable(
  "preferences",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null for the account's own. */
    workspaceId: uuid("workspace_id"),
    /** Null for the account's and a workspace's own. */
    boardId: uuid("board_id"),
    name: text("name").notNull(),
    value: text("value").notNull(),
    updatedAt: updatedAt(),
  },
  (table) => [
    // Checked only for a workspace's and a board's: a null workspace_id skips the keys.
    foreignKey({
      name: "preferences_member_fk",
      columns: [table.workspaceId, table.userId],
      foreignColumns: [workspaceMembers.workspaceId, workspaceMembers.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "preferences_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    check(
      "preferences_board_in_workspace",
      sql`${table.boardId} IS NULL OR ${table.workspaceId} IS NOT NULL`,
    ),
    unique("preferences_owner_name_unique")
      .on(table.userId, table.workspaceId, table.boardId, table.name)
      .nullsNotDistinct(),
  ],
);

/**
 * What changed on each board, who changed it and when, newest last. The API adds an entry in the
 * transaction of each change it records.
 */
export const historyEntries = pgTable(
  "history_entries",
  {
    id: id(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    /** The person or agent who made the change; null once they are deleted. */
    actorId: uuid("actor_id"),
    change: jsonb("change").$type<BoardChange>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    foreignKey({
      name: "history_entries_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "history_entries_actor_fk",
      columns: [table.actorId],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    // Ids grow with time, so a board's entries read newest first from this index.
    index("history_entries_board_idx").on(table.boardId, table.id),
    // For deleting users, whose entries forget them.
    index("history_entries_actor_idx").on(table.actorId),
  ],
);

/** A card's place in the rules of a card that required it, when it was deleted. */
export interface DeletedCardDependent {
  readonly cardId: string;
  /** Its rule before the delete took the card out of it, and after. */
  readonly ruleBefore: UnlockCondition | null;
  readonly ruleAfter: UnlockCondition | null;
}

/** What a deleted card held, so that it can be restored. */
export interface DeletedCardContents {
  readonly columnId: string;
  readonly title: string;
  readonly description: string;
  /**
   * Where the person who deleted it had placed it in their order of its column, null when they
   * hadn't. Cards deleted before each person had their own order hold the board's.
   */
  readonly position: string | null;
  readonly unlockCondition: UnlockCondition | null;
  readonly priorityId: string | null;
  readonly complexityId: string | null;
  readonly tagIds: readonly string[];
  readonly prerequisiteIds: readonly string[];
  readonly dependents: readonly DeletedCardDependent[];
  /**
   * Where the person who deleted it had placed it in the tree. Left out for cards deleted before
   * the tree kept places.
   */
  readonly treeX?: number | null;
  readonly treeY?: number | null;
  readonly createdBy: string | null;
  /** ISO 8601. */
  readonly createdAt: string;
}

/**
 * Cards deleted from a board, as they were, so that they can be restored with their id, number,
 * links and place in other cards' rules. Restoring one takes it out of here.
 */
export const deletedCards = pgTable(
  "deleted_cards",
  {
    /** The deleted card's id, which it gets back. */
    cardId: uuid("card_id").primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    number: integer("number").notNull(),
    contents: jsonb("contents").$type<DeletedCardContents>().notNull(),
    /** Who deleted it; null once they are deleted. */
    deletedBy: uuid("deleted_by"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "deleted_cards_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "deleted_cards_deleted_by_fk",
      columns: [table.deletedBy],
      foreignColumns: [users.id],
    }).onDelete("set null"),
    index("deleted_cards_board_idx").on(table.boardId),
    // For deleting users, whose deletes forget them.
    index("deleted_cards_deleted_by_idx").on(table.deletedBy),
  ],
);

/** A level as it was when deleted, so that it can be restored. */
export interface DeletedLevel {
  readonly id: string;
  readonly name: string;
  readonly color: LevelColor;
  readonly position: string;
}

/** A card a deleted level rated, and the level the delete gave it instead, if any. */
export interface LostRating {
  readonly cardId: string;
  readonly from: string;
  readonly to: string | null;
}

/** What a deleted part of a board held, so that it can be restored, by what it was. */
export type DeletedPartContents =
  | {
      readonly kind: "column";
      readonly name: string;
      readonly category: ColumnCategory;
      readonly position: string;
    }
  | {
      /** A level of the board's own. */
      readonly kind: "level";
      readonly scaleId: string;
      readonly level: DeletedLevel;
      readonly ratings: readonly LostRating[];
    }
  | {
      /** A scale of the board's own, given up for its workspace's. */
      readonly kind: "scale";
      readonly scale: CardScale;
      readonly levels: readonly DeletedLevel[];
      readonly ratings: readonly LostRating[];
    };

/**
 * Columns, levels and scales deleted from a board, so that they can be restored with their ids,
 * which other changes to undo name. Restoring one takes it out of here.
 */
export const deletedParts = pgTable(
  "deleted_parts",
  {
    /** The deleted part's id, which it gets back. */
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    boardId: uuid("board_id").notNull(),
    contents: jsonb("contents").$type<DeletedPartContents>().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "deleted_parts_board_fk",
      columns: [table.boardId, table.workspaceId],
      foreignColumns: [boards.id, boards.workspaceId],
    }).onDelete("cascade"),
    index("deleted_parts_board_idx").on(table.boardId),
  ],
);
