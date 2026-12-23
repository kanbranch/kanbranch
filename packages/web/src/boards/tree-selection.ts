import { type CardNode, withSelections } from "./tree-elements";
import { CARD_NODE_SIZE } from "./tree-shape";

/** The cards selected in the tree, as files are in a file explorer. */
export interface CardSelection {
  readonly ids: ReadonlySet<string>;
  /** The card a range starts from: the last one clicked without Shift. */
  readonly anchor: string | undefined;
}

export const NOTHING_SELECTED: CardSelection = { ids: new Set(), anchor: undefined };

/** The keys held during a click or while a box is drawn. */
interface HeldKeys {
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly shiftKey: boolean;
}

/**
 * The selection after a click on a card: that card alone, with Ctrl (or Cmd) also those selected
 * before, unless it was one of them, and with Shift every card in the box between it and the
 * anchor. Shift and Ctrl together add that box to the selection.
 */
export function selectionAfterClick(
  { ids, anchor }: CardSelection,
  cardId: string,
  keys: HeldKeys,
  nodes: readonly CardNode[],
): CardSelection {
  const adds = keys.ctrlKey || keys.metaKey;
  if (keys.shiftKey) {
    const from = nodes.some(({ id }) => id === anchor) && anchor !== undefined ? anchor : cardId;
    return {
      ids: new Set([...(adds ? ids : []), ...cardsBetween(nodes, from, cardId)]),
      anchor: from,
    };
  }
  if (!adds) {
    return { ids: new Set([cardId]), anchor: cardId };
  }
  const next = new Set(ids);
  if (!next.delete(cardId)) {
    next.add(cardId);
  }
  return { ids: next, anchor: cardId };
}

/** The cards already selected that a box starting with `keys` held adds to: all, or none. */
export function boxStartsFrom({ ids }: CardSelection, keys: HeldKeys): ReadonlySet<string> {
  return keys.ctrlKey || keys.metaKey || keys.shiftKey ? ids : NOTHING_SELECTED.ids;
}

/** The selection after React Flow's changes, `kept` staying selected whatever they say. */
export function withCardSelections(
  { ids, anchor }: CardSelection,
  changes: Iterable<{ readonly id: string; readonly selected: boolean }>,
  kept: ReadonlySet<string>,
): CardSelection {
  const next = new Set([...withSelections(ids, changes), ...kept]);
  const [only] = next;
  return { ids: next, anchor: next.size === 1 ? only : anchor };
}

/** The nodes with those of the `ids` selected. */
export function withNodesSelected(
  nodes: readonly CardNode[],
  ids: ReadonlySet<string>,
): CardNode[] {
  return nodes.map((node) => (ids.has(node.id) ? { ...node, selected: true } : node));
}

/** The cards touching the smallest box around two of them, those two included. */
function cardsBetween(nodes: readonly CardNode[], oneId: string, otherId: string): string[] {
  const corners = nodes.filter(({ id }) => id === oneId || id === otherId);
  const xs = corners.map(({ position }) => position.x);
  const ys = corners.map(({ position }) => position.y);
  return nodes
    .filter(
      ({ position: { x, y } }) =>
        x < Math.max(...xs) + CARD_NODE_SIZE.width &&
        x + CARD_NODE_SIZE.width > Math.min(...xs) &&
        y < Math.max(...ys) + CARD_NODE_SIZE.height &&
        y + CARD_NODE_SIZE.height > Math.min(...ys),
    )
    .map(({ id }) => id);
}
