import type { BoardDetail, Card } from "@kanbranch/api-client";
import { timeAgo } from "@/lib/relative-time";

/**
 * Who added the card and who last changed it, and when, in words: "Added by Ada 3 days ago.
 * Last changed by Planner (agent) yesterday." People the board doesn't know, such as deleted
 * agents, go unnamed.
 */
export function authorshipText(board: BoardDetail, card: Card, now: Date): string {
  const added = `Added${byWhom(board, card.createdBy)} ${timeAgo(card.createdAt, now)}.`;
  if (card.updatedAt === card.createdAt) {
    return added;
  }
  return `${added} Last changed${byWhom(board, card.updatedBy)} ${timeAgo(card.updatedAt, now)}.`;
}

function byWhom(board: BoardDetail, contributorId: string | null): string {
  const contributor = board.contributors.find(({ id }) => id === contributorId);
  if (contributor === undefined) {
    return "";
  }
  return ` by ${contributor.name}${contributor.kind === "agent" ? " (agent)" : ""}`;
}
