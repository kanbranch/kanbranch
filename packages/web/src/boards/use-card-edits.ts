import { type Card, ensureOk, type MovedCard, unwrap } from "@kanbranch/api-client";
import { toast } from "sonner";
import { api, errorMessage } from "@/api/client";
import {
  addingStep,
  deletingStep,
  editingStep,
  movingStep,
  restoringStep,
  type UndoStep,
} from "./board-undo";
import {
  type CardEdit,
  type NewCard,
  pendingCardId,
  withCardAdded,
  withCardEdited,
  withoutCard,
} from "./card-edits";
import { applyPlacement, type CardPlacement } from "./card-moves";
import { putTreeSpots } from "./tree-queries";
import type { Point } from "./tree-shape";
import { withTreeSpots } from "./tree-spots";
import { useBoardMutation } from "./use-board-mutation";
import { sendMove } from "./use-move-card";

/** What saving a card's form does: an update of the card, then a move, each if it changes. */
export interface CardSave {
  readonly edit: CardEdit | undefined;
  readonly placement: CardPlacement | undefined;
}

/** What the API answered a card's save with: the card updated and the move, as far as each ran. */
export interface SavedCard {
  readonly saved: Card | undefined;
  readonly moved: MovedCard | undefined;
}

/** A save whose update of the card went through, but whose move the API refused. */
export class CardNotMoved extends Error {
  constructor(cause: unknown) {
    super("The card was saved, but not moved.", { cause });
    this.name = "CardNotMoved";
  }
}

/** Adds a card last in its column on `boardId`, showing it at once. */
export function useCreateCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: (card: NewCard) => createCard(boardId, card),
    expected: withCardAdded,
    undoStep: (_card, created) => addingStep(created),
  });
}

/** A new card, and where the viewer puts it in the tree. */
export interface PlacedNewCard {
  readonly card: NewCard;
  readonly spot: Point;
}

/**
 * Adds a card to `boardId` at a place in the viewer's own arrangement of its tree, showing it
 * there at once, with every other card staying where they see it.
 */
export function useCreateCardAt(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: async ({ card, spot }: PlacedNewCard): Promise<Card> => {
      const created = await createCard(boardId, card);
      try {
        await putTreeSpots(boardId, { [created.id]: spot });
        return { ...created, treeSpot: spot };
      } catch (error) {
        // The card is there all the same: failing would have people add it twice.
        toast.error(`Added "${created.title}", but could not place it there.`, {
          description: errorMessage(error),
        });
        return created;
      }
    },
    expected: (board, { card, spot }) =>
      withTreeSpots(withCardAdded(board, card), { [pendingCardId(card.columnId)]: spot }),
    undoStep: (_card, created) => addingStep(created),
    keepsTree: () => true,
  });
}

function createCard(boardId: string, { columnId, title, tagIds }: NewCard): Promise<Card> {
  return unwrap(
    api.POST("/api/v1/boards/{boardId}/cards", {
      params: { path: { boardId } },
      body: { columnId, title, ...(tagIds !== undefined && { tagIds: [...tagIds] }) },
    }),
  );
}

/**
 * Saves a card's form on `boardId`, showing the card, its column and the new locks at once: its
 * fields in one request, links included, so they save whole or not at all, and then its move to
 * another column, judged on the card as saved, so a form that drops what kept it locked can move
 * it forward. One undo takes both back.
 *
 * @throws CardNotMoved when the API took the update but refused the move.
 */
export function useSaveCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: async ({ edit, placement }: CardSave): Promise<SavedCard> => {
      const saved = edit === undefined ? undefined : await updateCard(edit);
      if (placement === undefined) {
        return { saved, moved: undefined };
      }
      try {
        return { saved, moved: await sendMove(placement) };
      } catch (error) {
        throw saved === undefined ? error : new CardNotMoved(error);
      }
    },
    expected: (board, { edit, placement }) => {
      const edited = edit === undefined ? board : withCardEdited(board, edit);
      return placement === undefined ? edited : applyPlacement(edited, placement);
    },
    undoStep: ({ edit, placement }, { saved }, before) =>
      joinedSteps(
        edit === undefined || saved === undefined ? undefined : editingStep(before, edit, saved),
        placement === undefined ? undefined : movingStep(before, placement),
      ),
    keepsTree: ({ edit }) => edit?.changes.prerequisiteIds !== undefined,
  });
}

function updateCard({ cardId, changes, revision }: CardEdit): Promise<Card> {
  return unwrap(
    api.PATCH("/api/v1/cards/{cardId}", {
      params: {
        path: { cardId },
        header: revision === undefined ? {} : { "if-match": `"${revision}"` },
      },
      body: changes,
    }),
  );
}

/** One step taking back both, named after the first, or the one there is. */
function joinedSteps(
  first: UndoStep | undefined,
  second: UndoStep | undefined,
): UndoStep | undefined {
  if (first === undefined || second === undefined) {
    return first ?? second;
  }
  return { ...first, transitions: [...first.transitions, ...second.transitions] };
}

/** Deletes a card on `boardId` with its dependencies, showing the new locks at once. */
export function useDeleteCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: (cardId: string) =>
      ensureOk(api.DELETE("/api/v1/cards/{cardId}", { params: { path: { cardId } } })),
    expected: withoutCard,
    undoStep: (cardId, _answer, before) => deletingStep(before, cardId),
  });
}

/**
 * Puts a deleted card back on `boardId`. It shows once the API answers, which alone knows what
 * the card held.
 */
export function useRestoreCard(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: (cardId: string) =>
      unwrap(api.POST("/api/v1/cards/{cardId}/restore", { params: { path: { cardId } } })),
    expected: (board) => board,
    undoStep: (_cardId, restored) => restoringStep(restored),
  });
}
