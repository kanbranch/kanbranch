import type { ApiClient } from "@kanbranch/api-client";
import { KANBRANCH_VERSION } from "@kanbranch/core";
import { McpServer } from "@modelcontextprotocol/server";
import { registerBoardTools } from "./board-tools";
import { CardRefs } from "./card-refs";
import { registerReadTools } from "./read-tools";
import { registerTagTools } from "./tag-tools";
import { registerWriteTools } from "./write-tools";

const INSTRUCTIONS = `KanBranch is a kanban whose cards form a dependency graph, like a game's progression tree.
A card can require other cards (its prerequisites). It is locked until its unlock rule is met: by default every prerequisite done, or a custom rule such as "any of" or "at least 2 of" them.
Columns are named freely, but each has a category: not_started, active or done. Rules and locks only look at categories.
Cards have numbers, unique in their workspace, which people use to name them (#12): tools take a card's number or its id.
Cards may have a priority and a complexity, each a level of its board named in get_board's levels, lowest first.
Cards may have tags, which go by name: create_card and update_card set a card's, making the ones the workspace lacks, update_tag and delete_tag change the workspace's, and find_cards finds cards by them.
Start with list_boards, then get_board for the whole board or list_ready_cards for what can be worked on now. get_card explains one card in full, and find_cards finds cards by words in their title or description across the workspace's boards. To follow a board others work on, call wait_for_change with get_board's lastActivityAt, instead of get_board over and over; get_board_history says what changed and who did it.
Agents with the admin role make boards with create_board.
To plan work, create a card per step with create_card, link steps with add_prerequisite, and use set_unlock_rule when a step needs only some of its prerequisites. Move cards between columns with move_card as work progresses. To change part of a description, give edit_card the old and new text instead of sending it all with update_card. Write tools answer with the card as it is afterwards, as get_card gives it.`;

/**
 * The KanBranch MCP server: tools that call the API as the agent `api` authenticates as, so
 * they see and may do exactly what the agent's role allows.
 */
export function createKanbranchServer(api: ApiClient): McpServer {
  const server = new McpServer(
    { name: "kanbranch", title: "KanBranch", version: KANBRANCH_VERSION },
    { instructions: INSTRUCTIONS },
  );
  const cards = new CardRefs(api);
  registerReadTools(server, api, cards);
  registerWriteTools(server, api, cards);
  registerTagTools(server, api, cards);
  registerBoardTools(server, api, cards);
  return server;
}
