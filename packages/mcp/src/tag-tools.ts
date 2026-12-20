import { type ApiClient, ensureOk, type Tag, unwrap } from "@kanbranch/api-client";
import { LEVEL_COLORS } from "@kanbranch/core";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { CardRefs } from "./card-refs";
import { listed } from "./listed-schema";
import { jsonResult } from "./results";
import { tagNamed, tagNameInput, workspaceTags } from "./tag-names";

/** Tag tools change only KanBranch data, and the same call twice changes nothing more. */
const TAG_WRITES = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const color = z.enum(LEVEL_COLORS);

/** Tools that make, change and delete the tags of the agent's workspace. */
export function registerTagTools(server: McpServer, api: ApiClient, cards: CardRefs): void {
  server.registerTool(
    "update_tag",
    {
      title: "Make or change a tag",
      description:
        "Make a tag of your workspace, or rename or recolor one. Tags go by name, whatever its case.",
      inputSchema: listed(
        z.object({
          name: tagNameInput.describe("The tag, or the new tag's name."),
          newName: tagNameInput.optional().describe("A new name for the tag."),
          color: color
            .optional()
            .describe("Its color. A new tag without one gets the color the fewest tags have."),
        }),
      ),
      outputSchema: listed(
        z.object({ name: z.string(), color, made: z.boolean().describe("Whether it is new.") }),
      ),
      annotations: TAG_WRITES,
    },
    async ({ name, newName, color }) => {
      const workspaceId = await cards.workspaceId();
      const tags = await workspaceTags(api, workspaceId);
      const known = tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
      if (known === undefined && newName === undefined) {
        const made = await unwrap(
          api.POST("/api/v1/workspaces/{workspaceId}/tags", {
            params: { path: { workspaceId } },
            body: { name, color },
          }),
        );
        return jsonResult(tagResult(made, true));
      }
      const tag = known ?? tagNamed(tags, name);
      if (newName === undefined && color === undefined) {
        return jsonResult(tagResult(tag, false));
      }
      const changed = await unwrap(
        api.PATCH("/api/v1/tags/{tagId}", {
          params: { path: { tagId: tag.id } },
          body: { name: newName, color },
        }),
      );
      return jsonResult(tagResult(changed, false));
    },
  );

  server.registerTool(
    "delete_tag",
    {
      title: "Delete a tag",
      description: "Delete a tag of your workspace, taking it off every card that has it.",
      inputSchema: listed(z.object({ name: z.string().describe("The tag, by name.") })),
      outputSchema: listed(z.object({ deletedTag: z.string() })),
      annotations: TAG_WRITES,
    },
    async ({ name }) => {
      const tag = tagNamed(await workspaceTags(api, await cards.workspaceId()), name);
      await ensureOk(api.DELETE("/api/v1/tags/{tagId}", { params: { path: { tagId: tag.id } } }));
      return jsonResult({ deletedTag: tag.name });
    },
  );
}

function tagResult(tag: Tag, made: boolean): { name: string; color: Tag["color"]; made: boolean } {
  return { name: tag.name, color: tag.color, made };
}
