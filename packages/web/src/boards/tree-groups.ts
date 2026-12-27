import type { BoardDetail, LevelColor, TreeGroup } from "@kanbranch/api-client";
import type { Rect, Side } from "@/components/window-position";
import type { LaneKind } from "./tree-arrangement";
import { laneLabel } from "./tree-lane-groups";
import { LANE_MARGINS, type LaneBand } from "./tree-lanes";
import { CARD_NODE_SIZE, type Point } from "./tree-shape";
import { snapped } from "./tree-spots";

// Groups are named boxes the viewer draws around cards in their own arrangement of the tree. A
// card is in the groups its middle is in, so moving it in or out is all it takes. Where groups
// overlap, those later in the list are in front.

/** The most groups a tree has, as the API takes. */
export const MAX_TREE_GROUPS = 50;
/** Short enough for every group of a tree to fit in what the account keeps. */
export const MAX_GROUP_NAME_LENGTH = 100;
/** The most colors a group shows, as the API takes. */
const MAX_GROUP_COLORS = 20;
/** The size of a group made around no card. */
export const NEW_GROUP_SIZE = { width: 400, height: 240 } as const;
const MIN_GROUP_SIZE = { width: 160, height: 80 } as const;

/** Places of cards by card id. */
type Places = Readonly<Record<string, Point>>;

/** `rect` with its corners on the grid. */
function snappedRect({ x, y, width, height }: Rect): Rect {
  const start = snapped({ x, y });
  const end = snapped({ x: x + width, y: y + height });
  return { ...start, width: end.x - start.x, height: end.y - start.y };
}

/** `groups` with one more, named `name`, at `rect`. */
export function withGroupAdded(
  groups: readonly TreeGroup[],
  name: string,
  rect: Rect,
): readonly TreeGroup[] {
  return [...groups, { id: freeId(groups), name, ...snappedRect(rect) }];
}

function freeId(groups: readonly TreeGroup[]): string {
  const taken = new Set(groups.map(({ id }) => id));
  let number = groups.length + 1;
  while (taken.has(`g${number}`)) {
    number += 1;
  }
  return `g${number}`;
}

/** The group with a dot of `color` by its name, or none, instead of those it has. */
export function withGroupColor(
  { category: _category, colors: _colors, ...group }: TreeGroup,
  color: LevelColor | undefined,
): TreeGroup {
  return color === undefined ? group : { ...group, colors: [color] };
}

/** The group locked, so neither it nor the cards in it can be moved, or no longer. */
export function withGroupLocked(
  { locked: _locked, ...group }: TreeGroup,
  locked: boolean,
): TreeGroup {
  return locked ? { ...group, locked } : group;
}

/** The box around cards at `spots`, with room for a group's name, or undefined without any. */
export function rectAround(spots: readonly Point[]): Rect | undefined {
  if (spots.length === 0) {
    return undefined;
  }
  const { top, bottom, side } = LANE_MARGINS;
  const x = Math.min(...spots.map((spot) => spot.x)) - side;
  const y = Math.min(...spots.map((spot) => spot.y)) - top;
  const right = Math.max(...spots.map((spot) => spot.x)) + CARD_NODE_SIZE.width + side;
  const end = Math.max(...spots.map((spot) => spot.y)) + CARD_NODE_SIZE.height + bottom;
  return { x, y, width: right - x, height: end - y };
}

/**
 * The lanes by `by` of `board`'s tree as groups, named and marked as the lanes, which the tree
 * shows them as and keeps once the viewer changes it by hand.
 */
export function groupsFromLanes(
  board: BoardDetail,
  by: LaneKind,
  lanes: readonly LaneBand[],
): readonly TreeGroup[] {
  return lanes.slice(0, MAX_TREE_GROUPS).map(({ key, ...rect }, index) => {
    const { name, category, dots } = laneLabel(board, by, key);
    return {
      id: `g${index + 1}`,
      name: name.slice(0, MAX_GROUP_NAME_LENGTH),
      ...snappedRect(rect),
      ...(category !== undefined && { category }),
      ...(dots.length > 0 && { colors: dots.map(({ color }) => color).slice(0, MAX_GROUP_COLORS) }),
    };
  });
}

/** Whether the middle of a card at `spot` is in `rect`. */
function holds(rect: Rect, spot: Point): boolean {
  const x = spot.x + CARD_NODE_SIZE.width / 2;
  const y = spot.y + CARD_NODE_SIZE.height / 2;
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

function isInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** Whether `inner` is in `outer`, and not just as big. */
function isWhollyIn(inner: Rect, outer: Rect): boolean {
  return isInside(inner, outer) && !isInside(outer, inner);
}

/**
 * `groups` from back to front, as the tree draws them: in their order, but each in front of the
 * groups it is wholly in, which would cover it.
 */
export function stackedGroups(groups: readonly TreeGroup[]): readonly TreeGroup[] {
  const stack = new Set<TreeGroup>();
  function put(group: TreeGroup): void {
    if (!stack.has(group)) {
      groups.filter((other) => isWhollyIn(group, other)).forEach(put);
      stack.add(group);
    }
  }
  groups.forEach(put);
  return [...stack];
}

/**
 * How far in front each card in a group is, from 1, by card id: as far as the front group it is
 * in, so the cards of a group come to the front with it.
 */
export function cardLevels(groups: readonly TreeGroup[], places: Places): Record<string, number> {
  const levels: Record<string, number> = {};
  for (const [index, group] of stackedGroups(groups).entries()) {
    for (const id of Object.keys(cardsInGroup(group, places))) {
      levels[id] = index + 1;
    }
  }
  return levels;
}

/** The front one of `groups` at `point`, or undefined where there is none. */
export function groupAt(groups: readonly TreeGroup[], { x, y }: Point): TreeGroup | undefined {
  return stackedGroups(groups).findLast((group) => isInside({ x, y, width: 0, height: 0 }, group));
}

/** The cards among `places` that are in `group`. */
export function cardsInGroup(group: Rect, places: Places): Record<string, Point> {
  return Object.fromEntries(Object.entries(places).filter(([, spot]) => holds(group, spot)));
}

/** The ids of the cards among `places` that locked groups keep where they are. */
export function heldCards(groups: readonly TreeGroup[], places: Places): ReadonlySet<string> {
  return new Set(
    groups
      .filter(({ locked }) => locked)
      .flatMap((group) => Object.keys(cardsInGroup(group, places))),
  );
}

/** `group` and the groups wholly in it, which move with it unless they are locked. */
export function groupsMovingWith(
  group: TreeGroup,
  groups: readonly TreeGroup[],
): readonly TreeGroup[] {
  return groups.filter(
    (other) => other.id === group.id || (!other.locked && isInside(other, group)),
  );
}

/**
 * `groups` with the group `id` in front of the others, but behind the groups wholly in it, which
 * it would cover. The same list when it is there already.
 */
export function withGroupRaised(groups: readonly TreeGroup[], id: string): readonly TreeGroup[] {
  const raised = groups.find((group) => group.id === id);
  if (raised === undefined) {
    return groups;
  }
  const isWithin = (other: TreeGroup) => isWhollyIn(other, raised);
  const others = groups.filter((group) => group !== raised);
  const next = [
    ...others.filter((other) => !isWithin(other)),
    raised,
    ...others.filter((other) => isWithin(other)),
  ];
  return next.every((group, index) => group === groups[index]) ? groups : next;
}

/** `items` moved by `by`, which is on the grid. */
export function shifted<Item extends Point>(item: Item, by: Point): Item {
  return { ...item, x: item.x + by.x, y: item.y + by.y };
}

/**
 * `group` with its edges on `side` moved by `by`, on the grid, while the opposite ones stay put.
 * They stop where the group would get too small for its name.
 */
export function resizedGroup(group: TreeGroup, side: Side, by: Point): TreeGroup {
  const step = snapped(by);
  const across = resizedSpan(group.x, group.width, side.x, step.x, MIN_GROUP_SIZE.width);
  const down = resizedSpan(group.y, group.height, side.y, step.y, MIN_GROUP_SIZE.height);
  return { ...group, x: across.start, y: down.start, width: across.length, height: down.length };
}

function resizedSpan(
  start: number,
  length: number,
  side: Side["x"],
  by: number,
  min: number,
): { start: number; length: number } {
  const resized = Math.max(Math.min(min, length), length + side * by);
  return { start: side === -1 ? start + length - resized : start, length: resized };
}

/** `groups` with those of `changed` in the place of the ones with their ids. */
export function withGroupsReplaced(
  groups: readonly TreeGroup[],
  changed: Readonly<Record<string, TreeGroup>>,
): readonly TreeGroup[] {
  return groups.map((group) => changed[group.id] ?? group);
}

/** The most room fitting the view leaves for boxes past the cards, so a far one can't take it all. */
const MAX_REACH = 160;

/** How far `boxes`, lanes or groups, reach past the cards at `spots` on each side, up to a limit. */
export function reachPast(spots: readonly Point[], boxes: readonly Rect[]) {
  if (spots.length === 0 || boxes.length === 0) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const reach = (distance: number) => Math.min(MAX_REACH, Math.max(0, distance));
  return {
    top: reach(Math.min(...spots.map(({ y }) => y)) - Math.min(...boxes.map(({ y }) => y))),
    left: reach(Math.min(...spots.map(({ x }) => x)) - Math.min(...boxes.map(({ x }) => x))),
    right: reach(
      Math.max(...boxes.map(({ x, width }) => x + width)) -
        Math.max(...spots.map(({ x }) => x + CARD_NODE_SIZE.width)),
    ),
    bottom: reach(
      Math.max(...boxes.map(({ y, height }) => y + height)) -
        Math.max(...spots.map(({ y }) => y + CARD_NODE_SIZE.height)),
    ),
  };
}
