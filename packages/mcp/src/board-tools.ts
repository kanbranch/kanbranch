import { type ApiClient, unwrap, type Workspace } from "@kanbranch/api-client";
import { COLUMN_CATEGORIES, LOCK_POLICIES } from "@kanbranch/core";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { CardRefs } from "./card-refs";
import { listed } from "./listed-schema";
import { jsonResult } from "./results";

const madeBoardSchema = z.object({
  id: z.string(),
  name: z.string(),
  lockPolicy: z.enum(LOCK_POLICIES),
  columns: z.array(
    z.object({ id: z.string(), name: z.string(), category: z.enum(COLUMN_CATEGORIES) }),
  ),
});

/** Tools that make boards in the agent's workspace. */
export function registerBoardTools(server: McpServer, api: ApiClient, cards: CardRefs): void {
  server.registerTool(
    "create_board",
    {
      title: "Create a board",
      description:
        "Make a board in your workspace, with the columns its new boards start with. Only for agents with the admin role, which list_boards shows.",
      inputSchema: listed(
        z.object({
          name: z.string().trim().min(1).max(200),
          lockPolicy: z
            .enum(LOCK_POLICIES)
            .optional()
            .describe("What moving a locked card to a later category does. block by default."),
        }),
      ),
      outputSchema: listed(madeBoardSchema),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ name, lockPolicy }) => {
      const workspace = await cards.workspace();
      checkMayMakeBoards(workspace);
      const board = await unwrap(
        api.POST("/api/v1/workspaces/{workspaceId}/boards", {
          params: { path: { workspaceId: workspace.id } },
          body: { name, lockPolicy },
        }),
      );
      return jsonResult({
        id: board.id,
        name: board.name,
        lockPolicy: board.lockPolicy,
        columns: board.columns.map(({ id, name, category }) => ({ id, name, category })),
      });
    },
  );
}

/**
 * Keeps new boards to admin agents. The API lets every member make them, as people do in the
 * web app; agents make them only when someone trusted them with the role.
 *
 * @throws Error saying whom to ask, when the agent's role is member.
 */
function checkMayMakeBoards({ role, name }: Workspace): void {
  if (role === "member") {
    throw new Error(
      `Only agents with the admin role make boards, and yours in ${name} is member. Ask one of its owners or admins to make the board, or to give you the role.`,
    );
  }
}
