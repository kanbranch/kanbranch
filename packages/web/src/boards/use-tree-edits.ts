import type { BoardDetail, SavedTree, TreeGroup } from "@kanbranch/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { boardQuery } from "@/api/queries";
import { arrangingTreeTransition, ownTreeTransition } from "./board-undo";
import { cardsIn } from "./hidden-columns";
import { hasUnsavedTree, type OwnTree, sameGroups, spotsFrom } from "./own-tree";
import { CUSTOM_ARRANGEMENT, sameArrangement, type TreeArrangement } from "./tree-arrangement";
import { treeLayoutQuery } from "./tree-queries";
import type { TreeLayout } from "./tree-shape";
import { spotsShown, spotsToKeep, type TreeSpots } from "./tree-spots";
import { useUndoHistory } from "./undo-history";
import { ownTreeNow } from "./use-own-tree";
import { usePlaceCards } from "./use-tree-spots";

/** Asks whether `opening` may replace the viewer's own arrangement, and resolves to their answer. */
export type ConfirmReplacing = (opening: SavedTree) => Promise<boolean>;

/** A change of the tree by hand: of where cards are, of the groups around them, or of both. */
export interface TreeEdit {
  /** What it does, to follow "Undid": "moving #12 Build it in the tree". */
  readonly action: string;
  readonly spots?: TreeSpots;
  /** The groups as the edit leaves them. */
  readonly groups?: (groups: readonly TreeGroup[]) => readonly TreeGroup[];
  /** The saved arrangement the edit makes the tree one of, instead of the one it is of, if any. */
  readonly savedId?: string;
}

export interface TreeEditsOptions {
  readonly arrangement: TreeArrangement;
  /** The groups the tree shows, which are its lanes in an automatic arrangement. */
  readonly shownGroups: readonly TreeGroup[];
  /**
   * Changes the arrangement. `inViewAs` is the saved arrangement, if any, that shows already just
   * as it will, so the view stays where it is.
   */
  readonly onArrange: (arrangement: TreeArrangement, inViewAs: string | null) => void;
  readonly onOwnTreeChange: (ownTree: OwnTree) => void;
  readonly savedTrees: readonly SavedTree[];
  readonly confirmReplacing: ConfirmReplacing;
}

/**
 * Changes of the viewer's own arrangement of the tree of `board`, each a single step to undo.
 *
 * Editing an automatic arrangement makes it the viewer's own: every card keeps the place it
 * shows, lanes become groups, and the tree goes custom. Going custom forgets the places of the cards of the columns
 * `leftOut`, so they show again beside their links.
 */
export function useTreeEdits(
  board: BoardDetail,
  layout: TreeLayout,
  leftOut: ReadonlySet<string>,
  {
    arrangement,
    shownGroups,
    onArrange,
    onOwnTreeChange,
    savedTrees,
    confirmReplacing,
  }: TreeEditsOptions,
) {
  const queryClient = useQueryClient();
  const undoHistory = useUndoHistory();
  const placeCards = usePlaceCards(board.id);

  /** Whether showing another arrangement loses an own one, or changes to it, not saved. */
  function isUnsaved(): boolean {
    return (
      arrangement.kind === "custom" &&
      hasUnsavedTree(board, ownTreeNow(queryClient, board.id).groups, savedTrees)
    );
  }

  async function apply(
    action: string,
    spots: TreeSpots,
    ownTree: OwnTree,
    inViewAs: string | null,
  ): Promise<void> {
    const before = ownTreeNow(queryClient, board.id);
    const changed = Object.fromEntries(
      board.cards.flatMap(({ id, treeSpot }) => {
        const spot = spots[id];
        return spot === undefined || (spot?.x === treeSpot?.x && spot?.y === treeSpot?.y)
          ? []
          : [[id, spot]];
      }),
    );
    if (Object.keys(changed).length > 0) {
      await placeCards.mutateAsync({ action, spots: changed });
    } else {
      undoHistory?.record(board.id, { action, transitions: [] });
    }
    if (before.savedId !== ownTree.savedId || !sameGroups(before.groups, ownTree.groups)) {
      onOwnTreeChange(ownTree);
      undoHistory?.join(board.id, [ownTreeTransition(before, ownTree)]);
    }
    if (!sameArrangement(arrangement, CUSTOM_ARRANGEMENT)) {
      // Laid out before the tree goes custom, so no card moves meanwhile.
      const saved = queryClient.getQueryData(boardQuery(board.id).queryKey);
      if (saved !== undefined) {
        await queryClient.ensureQueryData(
          treeLayoutQuery(saved, CUSTOM_ARRANGEMENT, leftOut, () => layout),
        );
      }
      onArrange(CUSTOM_ARRANGEMENT, inViewAs);
      undoHistory?.join(board.id, [arrangingTreeTransition(arrangement, CUSTOM_ARRANGEMENT)]);
    }
  }

  /**
   * Makes a change by hand, keeping every other card where it shows.
   *
   * @throws ApiError if the API refuses it.
   */
  async function edit({
    action,
    spots = {},
    groups = (same) => same,
    savedId,
  }: TreeEdit): Promise<void> {
    if (arrangement.kind === "custom") {
      const own = ownTreeNow(queryClient, board.id);
      const edited = { groups: groups(own.groups), savedId: savedId ?? own.savedId };
      await apply(action, { ...spotsToKeep(board, layout), ...spots }, edited, edited.savedId);
      return;
    }
    const forgotten = Object.fromEntries(cardsIn(board, leftOut).map(({ id }) => [id, null]));
    const edited = { groups: groups(shownGroups), savedId: savedId ?? null };
    await apply(
      action,
      { ...forgotten, ...spotsShown(board, layout), ...spots },
      edited,
      edited.savedId,
    );
  }

  /**
   * Puts the cards and groups where `saved` has them, asking first when that loses changes,
   * unless the viewer is `sure`.
   *
   * @throws ApiError if the API refuses it.
   */
  async function open(saved: SavedTree, sure = false): Promise<void> {
    if (sure || !isUnsaved() || (await confirmReplacing(saved))) {
      await apply(
        `opening the arrangement ${saved.name}`,
        spotsFrom(board, saved),
        { groups: saved.groups, savedId: saved.id },
        null,
      );
    }
  }

  return { edit, open, isUnsaved };
}

export type TreeEdits = ReturnType<typeof useTreeEdits>;
