import type { BoardDetail, LevelColor, TreeGroup } from "@kanbranch/api-client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import type { Side } from "@/components/window-position";
import { cardsIn } from "./hidden-columns";
import { sameGroups } from "./own-tree";
import {
  cardsInGroup,
  groupsMovingWith,
  heldCards,
  resizedGroup,
  shifted,
  withGroupColor,
  withGroupLocked,
  withGroupsReplaced,
} from "./tree-groups";
import type { Point, TreeLayout } from "./tree-shape";
import { clearOfReserved, placesOf, snapped } from "./tree-spots";
import { NUDGE_REST_MS } from "./use-card-moves";
import type { TreeEdits } from "./use-tree-edits";

/** Groups and cards on the move, where they are now. */
interface GroupChange {
  readonly action: string;
  readonly groups: Readonly<Record<string, TreeGroup>>;
  readonly cards: Readonly<Record<string, Point>>;
}

const NO_CARDS: Readonly<Record<string, Point>> = {};

/**
 * The groups the tree shows, its lanes included, while they are moved, with their cards,
 * resized, renamed or recolored, and until the API has taken the change.
 *
 * The cards of the columns `leftOut`, which the tree doesn't show, move with their group too in the viewer's own (`isCustom`).
 * Locked groups neither move nor resize, and keep the cards in them where they are when a group
 * around them moves. When the others would land on one that stays, the whole group moves off it, up or down.
 */
export function useGroupMoves(
  board: BoardDetail,
  layout: TreeLayout,
  leftOut: ReadonlySet<string>,
  groups: readonly TreeGroup[],
  isCustom: boolean,
  edit: TreeEdits["edit"],
) {
  const [change, setChange] = useState<GroupChange>();
  // Of presses of the arrow keys, saved together once the keys rest.
  const nudged = useRef<Point>({ x: 0, y: 0 });
  const rest = useRef<number>(undefined);
  const latest = useRef<GroupChange>(undefined);
  // Their places only count in the viewer's own arrangement.
  const keptOut = isCustom ? cardsIn(board, leftOut) : [];

  function show(next: GroupChange | undefined): void {
    latest.current = next;
    setChange(next);
  }

  function move(group: TreeGroup, by: Point): void {
    if (group.locked) {
      return;
    }
    const step = snapped(by);
    const hidden = Object.fromEntries(
      keptOut.flatMap(({ id, treeSpot }) => (treeSpot === null ? [] : [[id, treeSpot]])),
    );
    const everyPlace = { ...layout.cards, ...hidden };
    const held = heldCards(groups, everyPlace);
    const places = Object.entries(cardsInGroup(group, everyPlace)).filter(([id]) => !held.has(id));
    show({
      action: `moving the group ${group.name} in the tree`,
      groups: Object.fromEntries(
        groupsMovingWith(group, groups).map((moving) => [moving.id, shifted(moving, step)]),
      ),
      cards: Object.fromEntries(places.map(([id, spot]) => [id, shifted(snapped(spot), step)])),
    });
  }

  function resize(group: TreeGroup, side: Side, by: Point): void {
    if (group.locked) {
      return;
    }
    show({
      action: `resizing the group ${group.name}`,
      groups: { [group.id]: resizedGroup(group, side, by) },
      cards: NO_CARDS,
    });
  }

  /** Gives the group another name, which shows at once and is saved right away. */
  function rename(group: TreeGroup, name: string): void {
    show({
      action: `renaming the group ${group.name || name}`,
      groups: { [group.id]: { ...group, name } },
      cards: NO_CARDS,
    });
    void drop();
  }

  /** Gives the group a dot of `color`, or none, which shows at once and is saved right away. */
  function recolor(group: TreeGroup, color: LevelColor | undefined): void {
    show({
      action: `changing the color of the group ${group.name}`,
      groups: { [group.id]: withGroupColor(group, color) },
      cards: NO_CARDS,
    });
    void drop();
  }

  /** Locks the group and the cards in it where they are, or lets them move again. */
  function lock(group: TreeGroup, locked: boolean): void {
    show({
      action: `${locked ? "locking" : "unlocking"} the group ${group.name}`,
      groups: { [group.id]: withGroupLocked(group, locked) },
      cards: NO_CARDS,
    });
    void drop();
  }

  /** Does `act` with how far the arrow keys went so far, and saves it once they rest. */
  function nudge(by: Point, act: (total: Point) => void): void {
    nudged.current = shifted(nudged.current, by);
    act(nudged.current);
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => dropLatest.current(), NUDGE_REST_MS);
  }

  function cancel(): void {
    window.clearTimeout(rest.current);
    nudged.current = { x: 0, y: 0 };
    show(undefined);
  }

  async function drop(): Promise<void> {
    window.clearTimeout(rest.current);
    nudged.current = { x: 0, y: 0 };
    const dropped = latest.current;
    if (dropped === undefined) {
      return;
    }
    const staying = keptOut.filter(({ id }) => !(id in dropped.cards));
    const spots = clearOfReserved(dropped.cards, placesOf(staying));
    const [cardId] = Object.keys(spots);
    const down =
      cardId === undefined ? 0 : (spots[cardId]?.y ?? 0) - (dropped.cards[cardId]?.y ?? 0);
    const settled = Object.fromEntries(
      Object.entries(dropped.groups).map(([id, group]) => [id, shifted(group, { x: 0, y: down })]),
    );
    const isChanged = !sameGroups(groups, withGroupsReplaced(groups, settled));
    try {
      if (isChanged) {
        await edit({
          action: dropped.action,
          spots,
          groups: (current) => withGroupsReplaced(current, settled),
        });
      }
    } catch (error) {
      toast.error("Could not change the group.", { description: errorMessage(error) });
    } finally {
      // Unless one is on the move again.
      if (latest.current === dropped) {
        show(undefined);
      }
    }
  }

  const dropLatest = useRef(drop);
  useEffect(() => {
    dropLatest.current = drop;
  });
  // Leaving the tree right after a key press still saves the change.
  useEffect(
    () => () => {
      if (nudged.current.x !== 0 || nudged.current.y !== 0) {
        void dropLatest.current();
      }
    },
    [],
  );

  return {
    /** The groups where they are now. */
    shown: change === undefined ? groups : withGroupsReplaced(groups, change.groups),
    /** The cards moving with one, where they are now. */
    movedCards: change?.cards ?? NO_CARDS,
    isMoving: change !== undefined,
    move,
    resize,
    rename,
    recolor,
    lock,
    nudge,
    drop,
    cancel,
  };
}

export type GroupMoves = ReturnType<typeof useGroupMoves>;
