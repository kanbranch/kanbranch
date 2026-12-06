import { type ApiClient, type BoardDetail, unwrap } from "@kanbranch/api-client";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { type CardView, cardView } from "./views";

/** A tool result carrying `value` both as structured content and as JSON text for the model. */
export function jsonResult(value: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }], structuredContent: value };
}

export function fetchBoard(api: ApiClient, boardId: string): Promise<BoardDetail> {
  return unwrap(api.GET("/api/v1/boards/{boardId}", { params: { path: { boardId } } }));
}

/** The board a card is on. */
export async function fetchBoardOfCard(api: ApiClient, cardId: string): Promise<BoardDetail> {
  const card = await unwrap(api.GET("/api/v1/cards/{cardId}", { params: { path: { cardId } } }));
  return fetchBoard(api, card.boardId);
}

/**
 * The card as it is now, explained against its board. Write tools answer with it, so agents
 * see a change's effect, such as a card becoming locked, without another call.
 *
 * @param boardId The card's board, when the caller knows it, which saves a request.
 */
export async function fetchCardView(
  api: ApiClient,
  cardId: string,
  boardId?: string,
): Promise<CardView> {
  const board =
    boardId === undefined ? await fetchBoardOfCard(api, cardId) : await fetchBoard(api, boardId);
  return cardView(board, cardId);
}
