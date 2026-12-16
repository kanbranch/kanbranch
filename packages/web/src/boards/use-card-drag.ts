import { move } from "@dnd-kit/helpers";
import type { DragDropProvider } from "@dnd-kit/react";
import type { BoardDetail } from "@kanbranch/api-client";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { type CardOrder, cardOrder } from "./board-lanes";
import { type CardPlacement, changedPlacement, hasCard, withDragged } from "./card-moves";

type DragHandlers = Pick<
  ComponentProps<typeof DragDropProvider>,
  "onDragStart" | "onDragOver" | "onDragEnd"
>;

type DragManager = Parameters<NonNullable<DragHandlers["onDragStart"]>>[1];

/** The card being dragged, and the order its drag is previewing. */
interface Draft {
  readonly cardId: string;
  readonly order: CardOrder;
}

/**
 * Drag state for a board: the card order to show, and the handlers for `DragDropProvider`.
 *
 * While a card is dragged the lanes follow the drag. When the board changes meanwhile, e.g.
 * because someone else moved a card, the lanes show the change with the dragged card kept where
 * the drag has it; when the card itself is deleted, the drag ends. On drop, `onDrop` gets the
 * new placement and the card stays where it was dropped until the promise it returns settles, so
 * it never jumps back while the move is on its way. `onDrop` must not reject.
 */
export function useCardDrag(
  board: BoardDetail,
  onDrop: (placement: CardPlacement) => Promise<void>,
): { order: CardOrder; handlers: DragHandlers } {
  const [draft, setDraft] = useState<Draft | null>(null);
  // Handlers read the latest draft from here: state may not have re-rendered between events.
  const latest = useRef<Draft | null>(null);
  const manager = useRef<DragManager | null>(null);

  function show(next: Draft | null): void {
    latest.current = next;
    setDraft(next);
  }

  const cardIsGone = draft !== null && !hasCard(board, draft.cardId);
  useEffect(() => {
    if (cardIsGone) {
      // Ends in `onDragEnd`, or does nothing if the card was dropped already.
      manager.current?.actions.stop({ canceled: true });
    }
  }, [cardIsGone]);

  const handlers: DragHandlers = {
    onDragStart: (event, dragManager) => {
      manager.current = dragManager;
      const cardId = event.operation.source?.id;
      show(typeof cardId === "string" ? { cardId, order: cardOrder(board) } : null);
    },
    onDragOver: (event) => {
      const current = latest.current;
      // Without the card, `move` would move the one now in its place.
      if (current !== null && hasCard(board, current.cardId)) {
        const { cardId, order } = current;
        show({ cardId, order: move(withDragged(board, order, cardId), event) });
      }
    },
    onDragEnd: (event) => {
      const current = latest.current;
      if (current === null || event.canceled || !hasCard(board, current.cardId)) {
        show(null);
        return;
      }
      const { cardId, order } = current;
      const placement = changedPlacement(board, withDragged(board, order, cardId), cardId);
      if (placement === undefined) {
        show(null);
        return;
      }
      void onDrop(placement).finally(() => {
        if (latest.current === current) {
          show(null);
        }
      });
    },
  };

  const order = draft === null ? cardOrder(board) : withDragged(board, draft.order, draft.cardId);
  return { order, handlers };
}
