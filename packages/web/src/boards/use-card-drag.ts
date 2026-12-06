import { move } from "@dnd-kit/helpers";
import type { DragDropProvider } from "@dnd-kit/react";
import type { BoardDetail } from "@kanbranch/api-client";
import { type ComponentProps, useRef, useState } from "react";
import { type CardOrder, cardOrder } from "./board-lanes";
import { type CardPlacement, changedPlacement } from "./card-moves";

type DragHandlers = Pick<
  ComponentProps<typeof DragDropProvider>,
  "onDragStart" | "onDragOver" | "onDragEnd"
>;

/** The order a drag is previewing, and the board it started from. */
interface Draft {
  readonly board: BoardDetail;
  readonly order: CardOrder;
}

/**
 * Drag state for a board: the card order to show, and the handlers for `DragDropProvider`.
 *
 * While a card is dragged the lanes follow the drag. On drop, `onDrop` gets the new placement
 * and the dragged order stays on screen until the promise it returns settles, so the card
 * never jumps back while the move is on its way. `onDrop` must not reject.
 */
export function useCardDrag(
  board: BoardDetail,
  onDrop: (placement: CardPlacement) => Promise<void>,
): { order: CardOrder; handlers: DragHandlers } {
  const [draft, setDraft] = useState<Draft | null>(null);
  // Handlers read the latest draft from here: state may not have re-rendered between events.
  const latest = useRef<Draft | null>(null);

  function show(next: Draft | null): void {
    latest.current = next;
    setDraft(next);
  }

  const handlers: DragHandlers = {
    onDragStart: () => show({ board, order: cardOrder(board) }),
    onDragOver: (event) => {
      const current = latest.current;
      if (current !== null) {
        show({ ...current, order: move(current.order, event) });
      }
    },
    onDragEnd: (event) => {
      const current = latest.current;
      const cardId = event.operation.source?.id;
      if (current === null || event.canceled || typeof cardId !== "string") {
        show(null);
        return;
      }
      const placement = changedPlacement(current.board, current.order, cardId);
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

  // Once the board changes, for example to the optimistic update, it already shows the move.
  const order = draft !== null && draft.board === board ? draft.order : cardOrder(board);
  return { order, handlers };
}
