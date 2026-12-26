import type { BoardDetail } from "@kanbranch/api-client";
import type { PositionChange } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { cardLabel } from "./card-edits";
import { cardsIn } from "./hidden-columns";
import type { Point, TreeLayout } from "./tree-shape";
import { clearOfReserved, placesOf, snapped } from "./tree-spots";
import type { TreeEdits } from "./use-tree-edits";

/** How long the arrow keys rest before the cards they moved are saved. */
export const NUDGE_REST_MS = 400;

/**
 * Where cards are while they are moved, and until the API has taken their new places. In an
 * automatic arrangement, moving one makes the arrangement the viewer's own, as `edit` does.
 *
 * The cards of the columns `leftOut` aren't in the tree: in custom (`isCustom`), cards dropped on
 * their places move off them, up or down.
 */
export function useCardMoves(
  board: BoardDetail,
  layout: TreeLayout,
  leftOut: ReadonlySet<string>,
  isCustom: boolean,
  edit: TreeEdits["edit"],
) {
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
    const settled = isCustom ? clearOfReserved(places, placesOf(cardsIn(board, leftOut))) : places;
    const isMoved = Object.entries(settled).some(([id, { x, y }]) => {
      const before = layout.cards[id];
      return before?.x !== x || before.y !== y;
    });
    const what = movedText(board, Object.keys(places));
    try {
      if (isMoved) {
        await edit({ action: `moving ${what} in the tree`, spots: settled });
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
