import {
  type ApiClient,
  ApiError,
  type BoardDetail,
  ensureOk,
  PROBLEM_TYPES,
  toApiCondition,
  unwrap,
} from "@kanbranch/api-client";
import { createUnlockConditionShape } from "@kanbranch/core";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { type CardRefs, cardRefInput } from "./card-refs";
import { type DescriptionEdit, editedDescription } from "./description-edits";
import { explainFailure, type FailedWrite } from "./errors";
import { type LevelNames, levelIdsByName, levelNameInputs, namesAnyLevel } from "./level-names";
import { listed, listedBriefly } from "./listed-schema";
import { restoredCardSchema, restoredCardView } from "./restored-card";
import { fetchBoard, fetchBoardOfCard, fetchCardView, jsonResult } from "./results";
import { tagIdsByName, tagNamesInput } from "./tag-names";
import { cardViewSchema } from "./views";

/** Write tools change only KanBranch data. Each sets its own destructive and idempotent hints. */
const WRITES = { readOnlyHint: false, openWorldHint: false } as const;

const cardId = cardRefInput("The card.");
const beforeCardId = cardRefInput(
  "Place it right before this card of the column, in your own order of it: each person and agent orders columns for themselves. Leave out to place it last.",
).optional();
const title = z.string().trim().min(1).max(500);
const description = z
  .string()
  .max(20_000)
  .describe("Markdown, GitHub's flavor: people see it formatted.");

const editedCardSchema = cardViewSchema.omit({ description: true });

const movedCardSchema = cardViewSchema.extend({
  warnings: z.array(z.string()),
});

const RULE_DESCRIPTION = `The card's unlock rule, or null for the default: every prerequisite done.
A rule is a tree of conditions over the card's own prerequisites (add them first with add_prerequisite):
{"type":"cardDone","card":"<prerequisite: #12 or its id>"} is met when that card is in a done column;
{"type":"all","conditions":[...]} and {"type":"any","conditions":[...]} need all or any of their conditions;
{"type":"atLeast","count":2,"conditions":[...]} needs that many.
Prerequisites the rule leaves out don't hold the card back.`;

/** Tools that change cards, their places and the dependencies between them. */
export function registerWriteTools(server: McpServer, api: ApiClient, cards: CardRefs): void {
  /** The id of the card `ref` names, or undefined when there is no ref. */
  const idOf = (ref: string | undefined) => (ref === undefined ? undefined : cards.idOf(ref));

  server.registerTool(
    "create_card",
    {
      title: "Create a card",
      description:
        "Add a card to a column. It starts with no prerequisites: link it with add_prerequisite.",
      inputSchema: listed(
        z.object({
          boardId: z.uuid().describe("A board id, from list_boards."),
          columnId: z.uuid().describe("A column id of that board, from get_board."),
          title,
          description: description.optional(),
          ...levelNameInputs,
          tags: tagNamesInput,
          beforeCardId,
        }),
      ),
      outputSchema: listedBriefly(cardViewSchema),
      annotations: { ...WRITES, destructiveHint: false, idempotentHint: false },
    },
    async ({ boardId, beforeCardId, priority, complexity, tags, ...fields }) => {
      const board = once(() => fetchBoard(api, boardId));
      const [beforeId, levels, tagIds] = await Promise.all([
        idOf(beforeCardId),
        levelIdsOn(board, { priority, complexity }),
        tagIdsOn(api, board, tags),
      ]);
      const card = await attempt({ board: () => fetchBoard(api, boardId) }, () =>
        unwrap(
          api.POST("/api/v1/boards/{boardId}/cards", {
            params: { path: { boardId } },
            body: { ...fields, ...levels, ...tagIds, beforeId },
          }),
        ),
      );
      return jsonResult(await fetchCardView(api, card.id, boardId));
    },
  );

  server.registerTool(
    "update_card",
    {
      title: "Update a card",
      description:
        "Change a card's title, description, priority, complexity or tags. Give at least one. To change part of a long description, use edit_card.",
      inputSchema: listed(
        z.object({
          cardId,
          title: title.optional(),
          description: description.optional(),
          ...levelNameInputs,
          tags: tagNamesInput,
          revision: z
            .string()
            .optional()
            .describe(
              "The card's revision as get_card or a write gave it. With it, nothing is saved if its title, description or unlock rule changed since; leave it out to replace them anyway.",
            ),
        }),
      ),
      outputSchema: listedBriefly(cardViewSchema),
      annotations: { ...WRITES, destructiveHint: true, idempotentHint: true },
    },
    async ({ cardId: ref, priority, complexity, tags, revision, ...changes }) => {
      const cardId = await cards.idOf(ref);
      const board = once(() => fetchBoardOfCard(api, cardId));
      const [levels, tagIds] = await Promise.all([
        levelIdsOn(board, { priority, complexity }),
        tagIdsOn(api, board, tags),
      ]);
      const card = await attempt(failedOn(api, cardId), () =>
        unwrap(
          api.PATCH("/api/v1/cards/{cardId}", {
            params: { path: { cardId }, header: ifMatch(revision) },
            body: { ...changes, ...levels, ...tagIds },
          }),
        ),
      );
      return jsonResult(await fetchCardView(api, cardId, card.boardId));
    },
  );

  server.registerTool(
    "edit_card",
    {
      title: "Edit a card's description",
      description:
        "Replace passages of a card's description and keep the rest as it is, instead of sending all of it again with update_card. Each old text must occur exactly once in the description as the edits before it leave it; if one doesn't, nothing is saved. Edits made by others meanwhile are kept: the passages are replaced in the description as it is when saved. Answers with the card, without the description.",
      inputSchema: listed(
        z.object({
          cardId,
          edits: z
            .array(
              z.object({
                oldText: z
                  .string()
                  .min(1)
                  .describe(
                    "Text of the description, exactly as get_card gives it, with enough around it to occur once.",
                  ),
                newText: z.string().describe("What it becomes. Empty to delete it."),
              }),
            )
            .min(1)
            .max(100)
            .describe("Applied in order."),
        }),
      ),
      outputSchema: listedBriefly(editedCardSchema),
      annotations: { ...WRITES, destructiveHint: true, idempotentHint: false },
    },
    async ({ cardId: ref, edits }) => {
      const cardId = await cards.idOf(ref);
      const boardId = await attempt(failedOn(api, cardId), () =>
        editDescription(api, cardId, edits),
      );
      const { description: _, ...edited } = await fetchCardView(api, cardId, boardId);
      return jsonResult(edited);
    },
  );

  server.registerTool(
    "move_card",
    {
      title: "Move a card",
      description:
        "Move a card to a column, or to another place in its own. Moving a locked card to a later category is refused on boards whose lock policy is block, and warned about on warn boards: tell the user the warnings it answers with.",
      inputSchema: listed(
        z.object({
          cardId,
          columnId: z.uuid().describe("The column to move it to, from get_board."),
          beforeCardId,
        }),
      ),
      outputSchema: listedBriefly(movedCardSchema),
      annotations: { ...WRITES, destructiveHint: false, idempotentHint: true },
    },
    async ({ cardId: ref, columnId, beforeCardId }) => {
      const [cardId, beforeId] = await Promise.all([cards.idOf(ref), idOf(beforeCardId)]);
      const moved = await attempt(failedOn(api, cardId), () =>
        unwrap(
          api.POST("/api/v1/cards/{cardId}/move", {
            params: { path: { cardId } },
            body: { columnId, beforeId },
          }),
        ),
      );
      const card = await fetchCardView(api, cardId, moved.boardId);
      const warnings = moved.warnings.map((warning) =>
        warning.code === "movedWhileLocked"
          ? `${card.title} is still locked: it waits on ${card.waitingOn ?? "its unlock rule"}. This board allows the move but warns about it.`
          : warning.message,
      );
      return jsonResult({ ...card, warnings });
    },
  );

  server.registerTool(
    "delete_card",
    {
      title: "Delete a card",
      description:
        "Delete a card and its links. Cards that required it drop it from their unlock rules. restore_card brings it back for a time, usually 30 days.",
      inputSchema: listed(z.object({ cardId })),
      outputSchema: listed(z.object({ deletedCardId: z.string() })),
      annotations: { ...WRITES, destructiveHint: true, idempotentHint: true },
    },
    async ({ cardId: ref }) => {
      const cardId = await cards.idOf(ref);
      await attempt(failedOn(api, cardId), () =>
        ensureOk(api.DELETE("/api/v1/cards/{cardId}", { params: { path: { cardId } } })),
      );
      return jsonResult({ deletedCardId: cardId });
    },
  );

  server.registerTool(
    "restore_card",
    {
      title: "Restore a deleted card",
      description:
        "Put back a card deleted lately, usually in the last 30 days, whoever deleted it, with its number, contents and links. What it could not get back, such as a column or links that would now close a loop, is in notRestored. get_board_history shows what was deleted.",
      inputSchema: listed(z.object({ cardId: cardRefInput("The deleted card.") })),
      outputSchema: listedBriefly(restoredCardSchema),
      annotations: { ...WRITES, destructiveHint: false, idempotentHint: false },
    },
    async ({ cardId: ref }) => {
      const cardId = await cards.deletedIdOf(ref);
      const restored = await unwrap(
        api.POST("/api/v1/cards/{cardId}/restore", { params: { path: { cardId } } }),
      );
      return jsonResult(restoredCardView(await fetchBoard(api, restored.boardId), restored));
    },
  );

  const link = z.object({
    cardId: cardRefInput("The card that requires the other."),
    prerequisiteId: cardRefInput("The card it requires, on the same board."),
  });

  server.registerTool(
    "add_prerequisite",
    {
      title: "Add a prerequisite",
      description:
        "Make a card require another card of its board. With the default rule the card waits for it right away; a custom rule only counts it once the rule mentions it. Refused if it would close a loop.",
      inputSchema: listed(link),
      outputSchema: listedBriefly(cardViewSchema),
      annotations: { ...WRITES, destructiveHint: false, idempotentHint: true },
    },
    async (refs) => {
      const [cardId, prerequisiteId] = await Promise.all([
        cards.idOf(refs.cardId),
        cards.idOf(refs.prerequisiteId),
      ]);
      await attempt(failedOn(api, cardId), () =>
        ensureOk(
          api.PUT("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
            params: { path: { cardId, prerequisiteId } },
          }),
        ),
      );
      return jsonResult(await fetchCardView(api, cardId));
    },
  );

  server.registerTool(
    "remove_prerequisite",
    {
      title: "Remove a prerequisite",
      description:
        "Stop a card from requiring another. The prerequisite also leaves the card's unlock rule.",
      inputSchema: listed(link),
      outputSchema: listedBriefly(cardViewSchema),
      annotations: { ...WRITES, destructiveHint: true, idempotentHint: true },
    },
    async (refs) => {
      const [cardId, prerequisiteId] = await Promise.all([
        cards.idOf(refs.cardId),
        cards.idOf(refs.prerequisiteId),
      ]);
      await attempt(failedOn(api, cardId), () =>
        ensureOk(
          api.DELETE("/api/v1/cards/{cardId}/prerequisites/{prerequisiteId}", {
            params: { path: { cardId, prerequisiteId } },
          }),
        ),
      );
      return jsonResult(await fetchCardView(api, cardId));
    },
  );

  server.registerTool(
    "set_unlock_rule",
    {
      title: "Set an unlock rule",
      description:
        "Set which of its prerequisites a card waits on, e.g. any one of them, or at least two.",
      inputSchema: listed(
        z.object({
          cardId,
          rule: createUnlockConditionShape().nullable().describe(RULE_DESCRIPTION),
        }),
      ),
      outputSchema: listedBriefly(cardViewSchema),
      annotations: { ...WRITES, destructiveHint: true, idempotentHint: true },
    },
    async ({ cardId: ref, rule }) => {
      const [cardId, ruleWithIds] = await Promise.all([
        cards.idOf(ref),
        rule === null ? null : cards.ruleWithIds(rule),
      ]);
      const card = await attempt(failedOn(api, cardId), () =>
        unwrap(
          api.PATCH("/api/v1/cards/{cardId}", {
            params: { path: { cardId } },
            body: { unlockCondition: ruleWithIds === null ? null : toApiCondition(ruleWithIds) },
          }),
        ),
      );
      return jsonResult(await fetchCardView(api, cardId, card.boardId));
    },
  );
}

/**
 * The level ids for the names a tool was given, looked up on the board, which is fetched only
 * when there are names.
 *
 * @throws Error naming the board's levels if a name isn't among them.
 */
async function levelIdsOn(board: () => Promise<BoardDetail>, names: LevelNames) {
  return namesAnyLevel(names) ? levelIdsByName(await board(), names) : {};
}

/** The tag ids the API takes for `names`, making the tags none has, or nothing without names. */
async function tagIdsOn(
  api: ApiClient,
  board: () => Promise<BoardDetail>,
  names: readonly string[] | undefined,
): Promise<{ tagIds?: string[] }> {
  return names === undefined ? {} : { tagIds: await tagIdsByName(api, await board(), names) };
}

/** `load`, called at most once: later calls share its first promise. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | undefined;
  return () => {
    loaded ??= load();
    return loaded;
  };
}

/** A write on an existing card, whose board is fetched only if its failure needs wording. */
/** How many times `edit_card` reads and saves a description that others keep changing. */
const EDIT_ATTEMPTS = 3;

/**
 * Replaces passages of a card's description as it is now, read and saved with its revision. When
 * someone saves the card in between, it reads it again and replaces them in theirs.
 *
 * @returns The card's board.
 * @throws ApiError `cardChanged` when the card kept changing, and `editedDescription`'s errors.
 */
async function editDescription(
  api: ApiClient,
  cardId: string,
  edits: readonly DescriptionEdit[],
): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const card = await unwrap(api.GET("/api/v1/cards/{cardId}", { params: { path: { cardId } } }));
    try {
      await unwrap(
        api.PATCH("/api/v1/cards/{cardId}", {
          params: { path: { cardId }, header: ifMatch(card.revision) },
          body: { description: editedDescription(card.description, edits) },
        }),
      );
      return card.boardId;
    } catch (error) {
      const changed =
        error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.cardChanged;
      if (!changed || attempt === EDIT_ATTEMPTS) {
        throw error;
      }
    }
  }
}

/** The `If-Match` header naming a card's revision, or none without one. */
function ifMatch(revision: string | undefined): { "if-match"?: string } {
  return revision === undefined ? {} : { "if-match": `"${revision}"` };
}

function failedOn(api: ApiClient, cardId: string): FailedWrite {
  return { board: () => fetchBoardOfCard(api, cardId), cardId };
}

/** Runs an API write, rewording its failure for agents. */
async function attempt<Result>(write: FailedWrite, call: () => Promise<Result>): Promise<Result> {
  try {
    return await call();
  } catch (error) {
    throw await explainFailure(error, write);
  }
}
