import type { BoardDetail, RestoredCard } from "@kanbranch/api-client";
import { z } from "zod";
import { type CardView, cardView, cardViewSchema } from "./views";

export const restoredCardSchema = cardViewSchema.extend({
  notRestored: z.array(z.string()),
});

export type RestoredCardView = CardView & { readonly notRestored: string[] };

/** The card restored on `board`, with what it did not get back in words. */
export function restoredCardView(board: BoardDetail, restored: RestoredCard): RestoredCardView {
  const view = cardView(board, restored.id);
  return { ...view, notRestored: lossText(board, view.column.name, restored.lost) };
}

function lossText(board: BoardDetail, columnName: string, lost: RestoredCard["lost"]): string[] {
  const required = splitByBoard(board, lost.prerequisiteIds);
  const requiring = splitByBoard(board, lost.dependentIds);
  return [
    ...(lost.column ? [`Its column is gone, so it is in ${columnName}.`] : []),
    ...(lost.priority ? ["Its priority level is gone."] : []),
    ...(lost.complexity ? ["Its complexity level is gone."] : []),
    ...(lost.tags > 0 ? [`Tags it had that are gone: ${lost.tags}.`] : []),
    ...required.names.map((name) => `It no longer requires ${name}: that would close a loop now.`),
    ...(required.gone > 0 ? [`Cards it required that are gone: ${required.gone}.`] : []),
    ...requiring.names.map((name) => `${name} no longer requires it: that would close a loop now.`),
    ...(requiring.gone > 0 ? [`Cards that required it that are gone: ${requiring.gone}.`] : []),
  ];
}

/** The names of the cards still on `board`, whose links only a loop keeps out, and how many aren't. */
function splitByBoard(
  board: BoardDetail,
  cardIds: readonly string[],
): { names: string[]; gone: number } {
  const names = board.cards
    .filter(({ id }) => cardIds.includes(id))
    .map(({ number, title }) => `#${number} ${title}`);
  return { names, gone: cardIds.length - names.length };
}
