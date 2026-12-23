import type { BoardDetail } from "@kanbranch/api-client";
import { useQueryClient } from "@tanstack/react-query";
import type { PositionChange } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { arrangingTreeTransition } from "./board-undo";
import { cardLabel } from "./card-edits";
import { cardsIn } from "./hidden-columns";
import { CUSTOM_ARRANGEMENT, type TreeArrangement } from "./tree-arrangement";
import { treeLayoutQuery } from "./tree-queries";
import type { Point, TreeLayout } from "./tree-shape";
import {
  clearOfReserved,
  isArranged,
  snapped,
  spotsShown,
  spotsToKeep,
  type TreeSpots,
} from "./tree-spots";
import { useUndoHistory } from "./undo-history";
import { usePlaceCards } from "./use-tree-spots";

/** How long the arrow keys rest before the cards they moved are saved. */
const NUDGE_REST_MS = 400;

/** How the tree is arranged, and how cards moved in an automatic arrangement change that. */
export interface MovesArrangement {
  readonly arrangement: TreeArrangement;
  readonly onArrange: (arrangement: TreeArrangement) => void;
  /**
   * Asks whether the viewer's own places give way to the cards as the tree shows them now, and
   * resolves to their answer.
   */
  readonly confirmReplacing: () => Promise<boolean>;
}

/**
 * Where cards are while they are moved, and until the API has taken their new places. In an
 * automatic arrangement, the cards keep the places it gave them, as the viewer's own, and the
 * tree goes custom, after asking when that replaces places the viewer gave cards before.
 *
 * The cards of the columns `leftOut` aren't in the tree: in custom, cards dropped on their places
 * move off them, up or down, and going custom forgets their places, so they show again beside
 * their links.
 */
export function useCardMoves(
  board: BoardDetail,
  layout: TreeLayout,
  leftOut: ReadonlySet<string>,
  { arrangement, onArrange, confirmReplacing }: MovesArrangement,
) {
  const queryClient = useQueryClient();
  const undoHistory = useUndoHistory();
  const placeCards = usePlaceCards(board.id);
  const [moved, setMoved] = useState<Readonly<Record<string, Point>>>({});
  // Moves by the arrow keys, saved together once the keys rest.
  const nudged = useRef<Readonly<Record<string, Point>>>({});
  const rest = useRef<number>(undefined);

  function onMove(changes: readonly PositionChange[]): void {
    const positions = Object.fromEntries(
      changes.flatMap(({ id, position }) => (position === undefined ? [] : [[id, position]])),
    );
    setMoved((current) => ({ ...current, ...positions }));
    if (!changes.some(({ dragging }) => dragging === true)) {
      nudged.current = { ...nudged.current, ...positions };
      window.clearTimeout(rest.current);
      rest.current = window.setTimeout(() => saveLatest.current(), NUDGE_REST_MS);
    }
  }

  async function save(): Promise<void> {
    window.clearTimeout(rest.current);
    const places = Object.fromEntries(
      Object.entries(nudged.current).map(([id, position]) => [id, snapped(position)]),
    );
    nudged.current = {};
    const automatic = arrangement.kind !== "custom";
    const hidden = cardsIn(board, leftOut).flatMap(({ id, treeSpot }) =>
      treeSpot === null ? [] : [{ id, treeSpot }],
    );
    const settled = automatic
      ? places
      : clearOfReserved(
          places,
          hidden.map(({ treeSpot }) => treeSpot),
        );
    const isMoved = Object.entries(settled).some(([id, { x, y }]) => {
      const before = layout.cards[id];
      return before?.x !== x || before.y !== y;
    });
    const what = movedText(board, Object.keys(places));
    try {
      if (!isMoved || (automatic && isArranged(board) && !(await confirmReplacing()))) {
        return;
      }
      const forgotten: TreeSpots = Object.fromEntries(hidden.map(({ id }) => [id, null]));
      await placeCards.mutateAsync({
        action: `moving ${what} in the tree`,
        // The others stay where they are, instead of the tree laying them out around these.
        spots: {
          ...(automatic
            ? { ...forgotten, ...spotsShown(board, layout) }
            : spotsToKeep(board, layout)),
          ...settled,
        },
      });
      if (automatic) {
        // Laid out before the tree goes custom, so no card moves meanwhile.
        const saved = queryClient.getQueryData(boardQuery(board.id).queryKey);
        if (saved !== undefined) {
          await queryClient.ensureQueryData(treeLayoutQuery(saved, CUSTOM_ARRANGEMENT, leftOut));
        }
        onArrange(CUSTOM_ARRANGEMENT);
        undoHistory?.join(board.id, [arrangingTreeTransition(arrangement, CUSTOM_ARRANGEMENT)]);
      }
    } catch (error) {
      toast.error(`Could not move ${what}.`, { description: errorMessage(error) });
    } finally {
      // Unless they are on the move again.
      setMoved((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id, spot]) => {
            const place = places[id];
            return place === undefined || place.x !== spot.x || place.y !== spot.y;
          }),
        ),
      );
    }
  }

  const saveLatest = useRef(save);
  useEffect(() => {
    saveLatest.current = save;
  });
  // Leaving the tree right after a key press still saves the move.
  useEffect(
    () => () => {
      if (Object.keys(nudged.current).length > 0) {
        void saveLatest.current();
      }
    },
    [],
  );

  return { moved, onMove, onDrop: save };
}

/** What moved, for a sentence: a card by its label, or how many. */
function movedText(board: BoardDetail, cardIds: readonly string[]): string {
  const card = cardIds.length === 1 ? board.cards.find(({ id }) => id === cardIds[0]) : undefined;
  return card === undefined ? `${cardIds.length} cards` : cardLabel(card);
}
