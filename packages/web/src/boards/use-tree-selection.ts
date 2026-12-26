import type { SelectionChange } from "@xyflow/react";
import { type MouseEvent, useRef, useState } from "react";
import { type CardNode, withSelections } from "./tree-elements";
import {
  boxStartsFrom,
  NOTHING_SELECTED,
  selectionAfterClick,
  withCardSelections,
} from "./tree-selection";

/** Which cards and links are selected, and React Flow's handlers that change it. */
export function useTreeSelection(placedNodes: readonly CardNode[]) {
  const [cards, setCards] = useState(NOTHING_SELECTED);
  const [edgeIds, setEdgeIds] = useState<ReadonlySet<string>>(() => new Set());
  // While a box is drawn, the cards selected before that it adds to.
  const box = useRef<ReadonlySet<string> | null>(null);

  return {
    cards,
    edgeIds,
    selectCards(changes: readonly SelectionChange[]): void {
      const kept = box.current ?? NOTHING_SELECTED.ids;
      setCards((current) => withCardSelections(current, changes, kept));
    },
    selectEdges(changes: readonly SelectionChange[]): void {
      // A box takes the links of its cards too, which Delete would then remove with no warning.
      const wanted = box.current === null ? changes : changes.filter((change) => !change.selected);
      setEdgeIds((current) => withSelections(current, wanted));
    },
    onNodeClick(event: MouseEvent, { id }: CardNode): void {
      setCards(selectionAfterClick(cards, id, event, placedNodes));
    },
    selectOnly(cardId: string): void {
      setCards({ ids: new Set([cardId]), anchor: cardId });
    },
    onSelectionStart(event: MouseEvent): void {
      box.current = boxStartsFrom(cards, event);
    },
    onSelectionEnd(): void {
      box.current = null;
    },
  };
}
