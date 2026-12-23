import { move } from "@dnd-kit/helpers";
import type { DragDropProvider } from "@dnd-kit/react";
import type { BoardDetail } from "@kanbranch/api-client";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { type CardOrder, cardOrder } from "./board-lanes";
import { hasCard, withDragged } from "./card-moves";
import { type CardDrop, droppedCard, type LaneSorts, shownOrder } from "./lane-sorts";

type DragHandlers = Pick<
  ComponentProps<typeof DragDropProvider>,
  "onDragStart" | "onDragOver" | "onDragEnd"
>;

type DragManager = Parameters<NonNullable<DragHandlers["onDragStart"]>>[1];

/** The card being dragged, and the order its drag is previewing, as the lanes show it. */
interface Draft {
  readonly cardId: string;
  /** The column it was dragged from, whose order the drag changes even when it is sorted. */
  readonly from: string;
  readonly order: CardOrder;
}

/**
 * Drag state for a board: the card order to show, and the handlers for `DragDropProvider`.
 *
 * Columns the viewer sorted show their cards in `sorts`' order, and a card dragged in from
 * another column where their sort puts it: dropped there, it goes last in their custom order.
 * The column a card is dragged from follows the drag even when it is sorted, and dropping the
 * card elsewhere than its sort puts it rearranges that column (see `droppedCard`). When the board
 * changes during a drag, e.g. because someone else moved a card, the lanes show the change with
 * the dragged card kept where the drag has it; when the card itself is deleted, the drag ends.
 * On drop, `onDrop` gets what the drop does and the card stays where it was dropped until the
 * promise it returns settles, so it never jumps back while the move is on its way, or while the
 * viewer is asked about it. `onDrop` must not reject.
 */
export function useCardDrag(
  board: BoardDetail,
  sorts: LaneSorts,
  onDrop: (drop: CardDrop) => Promise<void>,
): { order: CardOrder; handlers: DragHandlers } {
  const [draft, setDraft] = useState<Draft | null>(null);
  // Handlers read the latest draft from here: state may not have re-rendered between events.
  const latest = useRef<Draft | null>(null);
  const manager = useRef<DragManager | null>(null);

  function show(next: Draft | null): void {
    latest.current = next;
    setDraft(next);
  }

  /**
   * `show`, rendered before this returns. dnd-kit's optimistic sorting moves the card's element
   * itself unless the order it finds rendered has changed already; moved by both, React then
   * fails to remove it from the column it left.
   */
  function showNow(next: Draft): void {
    flushSync(() => show(next));
  }

  /** `order` with the columns sorted, but for the one `draft` was dragged from. */
  function sortedDuring(order: CardOrder, { cardId, from }: Draft): CardOrder {
    const others = Object.fromEntries(Object.entries(sorts).filter(([id]) => id !== from));
    // Dropped in another column, the card counts as changed then: it shows where that puts it.
    const updatedAt = new Date().toISOString();
    const cards = board.cards.map((card) => (card.id === cardId ? { ...card, updatedAt } : card));
    return shownOrder({ ...board, cards }, order, others);
  }

  /** `draft`'s order put on the latest board, as the lanes show it. */
  function shown(draft: Draft): CardOrder {
    const current = shownOrder(board, cardOrder(board), sorts);
    return sortedDuring(withDragged(current, draft.order, draft.cardId), draft);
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
      const from = board.cards.find((card) => card.id === cardId)?.columnId;
      show(
        typeof cardId === "string" && from !== undefined
          ? { cardId, from, order: shownOrder(board, cardOrder(board), sorts) }
          : null,
      );
    },
    onDragOver: (event) => {
      const current = latest.current;
      // Without the card, `move` would move the one now in its place.
      if (current !== null && hasCard(board, current.cardId)) {
        showNow({ ...current, order: sortedDuring(move(shown(current), event), current) });
      }
    },
    onDragEnd: (event) => {
      const current = latest.current;
      if (current === null || event.canceled || !hasCard(board, current.cardId)) {
        show(null);
        return;
      }
      const drop = droppedCard(board, shown(current), current.cardId, sorts);
      if (drop === undefined) {
        show(null);
        return;
      }
      void onDrop(drop).finally(() => {
        if (latest.current === current) {
          show(null);
        }
      });
    },
  };

  const order = draft === null ? shownOrder(board, cardOrder(board), sorts) : shown(draft);
  return { order, handlers };
}
