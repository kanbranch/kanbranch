import { placingStep } from "./board-undo";
import { putTreeSpots } from "./tree-queries";
import { type TreeSpots, withTreeSpots } from "./tree-spots";
import { useBoardMutation } from "./use-board-mutation";

/** A change of cards' places in the tree. */
export interface TreePlacing {
  /** What it does, to follow "Undid": "moving #12 Build it in the tree". */
  readonly action: string;
  readonly spots: TreeSpots;
}

/** Puts cards of `boardId` in new places in its tree, showing them there at once. */
export function usePlaceCards(boardId: string) {
  return useBoardMutation(boardId, {
    mutationFn: ({ spots }: TreePlacing) => putTreeSpots(boardId, spots),
    expected: (board, { spots }) => withTreeSpots(board, spots),
    undoStep: ({ action, spots }, _answer, before) => placingStep(before, action, spots),
  });
}
