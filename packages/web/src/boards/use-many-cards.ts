import type { BoardDetail } from "@kanbranch/api-client";
import { ensureOk } from "@kanbranch/api-client";
import { toast } from "sonner";
import { api, errorMessage } from "@/api/client";
import { titleOf } from "./board-lanes";
import { deletingCardsStep, movingCardsStep, type UndoStep } from "./board-undo";
import { withoutCard } from "./card-edits";
import { applyPlacement, type CardPlacement, movesTogether } from "./card-moves";
import { useBoardMutation } from "./use-board-mutation";
import { sendMove, warnStillLocked } from "./use-move-card";

/** How far changes to several cards got: those done, and what stopped the rest, if anything. */
interface Progress<Change> {
  readonly done: readonly Change[];
  readonly failure?: { readonly change: Change; readonly error: unknown };
}

/** Does `changes` one after the other, up to the first the API refuses. */
async function inSequence<Change>(
  changes: readonly Change[],
  send: (change: Change) => Promise<unknown>,
): Promise<Progress<Change>> {
  const done: Change[] = [];
  for (const change of changes) {
    try {
      await send(change);
      done.push(change);
    } catch (error) {
      return { done, failure: { change, error } };
    }
  }
  return { done };
}

/**
 * Changes to several cards of `board` at once, shown right away and each a single step to undo.
 * When the API refuses one, those before it stay done and a toast says which it was.
 */
export function useManyCards(board: BoardDetail) {
  const remove = useBoardMutation(board.id, {
    mutationFn: (cardIds: readonly string[]) =>
      inSequence(cardIds, (cardId) =>
        ensureOk(api.DELETE("/api/v1/cards/{cardId}", { params: { path: { cardId } } })),
      ),
    expected: (before, cardIds) => cardIds.reduce(withoutCard, before),
    undoStep: (_cardIds, { done }, before): UndoStep | undefined => deletingCardsStep(before, done),
  });
  const move = useBoardMutation(board.id, {
    mutationFn: (placements: readonly CardPlacement[]) =>
      inSequence(placements, async (placement) => {
        const { warnings } = await sendMove(placement);
        if (warnings.length > 0) {
          warnStillLocked(titleOf(board, placement.cardId));
        }
      }),
    expected: (before, placements) => placements.reduce(applyPlacement, before),
    undoStep: (_placements, { done }, before): UndoStep | undefined =>
      movingCardsStep(before, done),
  });

  async function deleteCards(cardIds: readonly string[]): Promise<void> {
    const { done, failure } = await remove.mutateAsync(cardIds);
    const [first] = done;
    if (failure !== undefined) {
      toast.error(`Could not delete "${titleOf(board, failure.change)}".`, {
        description: errorMessage(failure.error),
      });
    } else if (first !== undefined) {
      toast.success(
        done.length === 1 ? `Deleted "${titleOf(board, first)}".` : `Deleted ${done.length} cards.`,
      );
    }
  }

  /** Moves the cards last into a column, but those in it already. */
  async function moveCards(cardIds: readonly string[], columnId: string): Promise<void> {
    const placements = movesTogether(board, cardIds, columnId) ?? [];
    if (placements.length === 0) {
      return;
    }
    const { failure } = await move.mutateAsync(placements);
    if (failure !== undefined) {
      toast.error(`Could not move "${titleOf(board, failure.change.cardId)}".`, {
        description: errorMessage(failure.error),
      });
    }
  }

  return { deleteCards, moveCards };
}
