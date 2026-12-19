import { type ApiClient, type BoardDetail, unwrap } from "@kanbranch/api-client";
import { TAG_NAME_MAX_LENGTH, tagNameProblem } from "@kanbranch/core";
import { z } from "zod";

/** The most tags a card can have, as the API takes them. */
const MAX_CARD_TAGS = 50;

/** Tool input naming a card's tags, which replace those it has, or left out to keep them. */
export const tagNamesInput = z
  .array(
    z
      .string()
      .trim()
      .max(TAG_NAME_MAX_LENGTH)
      .superRefine((name, context) => {
        const problem = tagNameProblem(name);
        if (problem !== undefined) {
          context.addIssue({ code: "custom", message: problem });
        }
      }),
  )
  .max(MAX_CARD_TAGS)
  .optional()
  .describe(
    "The card's tags, by name, replacing those it has: [] for none. A name the workspace has no tag for, whatever its case, makes a new tag.",
  );

/**
 * The ids of the tags named `names` in the board's workspace, matched without regard to case,
 * each once. Names no tag has become new tags of the workspace first.
 *
 * @throws ApiError if the API refuses to make one of them.
 */
export async function tagIdsByName(
  api: ApiClient,
  board: BoardDetail,
  names: readonly string[],
): Promise<string[]> {
  const byName = new Map(board.tags.map((tag) => [tag.name.toLowerCase(), tag.id]));
  const ids = new Set<string>();
  for (const name of names) {
    const known = byName.get(name.toLowerCase());
    const id = known ?? (await makeTag(api, board.workspaceId, name));
    byName.set(name.toLowerCase(), id);
    ids.add(id);
  }
  return [...ids];
}

async function makeTag(api: ApiClient, workspaceId: string, name: string): Promise<string> {
  const tag = await unwrap(
    api.POST("/api/v1/workspaces/{workspaceId}/tags", {
      params: { path: { workspaceId } },
      body: { name },
    }),
  );
  return tag.id;
}
