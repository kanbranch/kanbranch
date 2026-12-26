import type { LevelColor, TreeGroup } from "@kanbranch/api-client";
import { type MouseEvent, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ColorChoices } from "./level-colors";
import { GROUP_BAR } from "./tree-group-boxes";
import type { Point } from "./tree-shape";

/** What keeps the browser's own menu, to paste or to copy an address. */
const KEEPS_BROWSER_MENU = "input, textarea, a";

/** Where the tree's menu was opened, and over which card or group's bar, if any. */
interface OpenedAt extends Point {
  readonly cardId: string | undefined;
  readonly groupId: string | undefined;
  /** What gets the focus back when the menu closes. */
  readonly focused: Element | null;
}

/**
 * The menu that a right click on the tree, or a long press (`menuOnLongPress`), opens at the pointer: give `onContextMenu` to React Flow
 * and `menu` to `TreeContextMenu`. Its panels, and fields in it, keep the browser's.
 */
export function useTreeContextMenu() {
  const [open, setOpen] = useState(false);
  // Stays while the menu closes.
  const [at, setAt] = useState<OpenedAt>({
    x: 0,
    y: 0,
    cardId: undefined,
    groupId: undefined,
    focused: null,
  });

  /** Returns the card the menu opened over, or undefined over anything else. */
  function onContextMenu(event: MouseEvent): string | undefined {
    const { target, clientX: x, clientY: y } = event;
    const opens =
      target instanceof Element &&
      target.closest(".react-flow__renderer") !== null &&
      target.closest(KEEPS_BROWSER_MENU) === null;
    if (!opens) {
      return undefined;
    }
    event.preventDefault();
    const cardId = target.closest(".react-flow__node")?.getAttribute("data-id") ?? undefined;
    const groupId = target.closest(`[${GROUP_BAR}]`)?.getAttribute(GROUP_BAR) ?? undefined;
    setAt({ x, y, cardId, groupId, focused: document.activeElement });
    setOpen(true);
    return cardId;
  }

  return { onContextMenu, menu: { open, setOpen, at } };
}

/**
 * Over the bar of a group, `group`, changes the color of the dot by its name or deletes it, keeping
 * its cards. Anywhere else, adds a group to the tree: around `cardIds`, those selected or the one
 * under the pointer, or without any, an empty one where the menu opened.
 */
export function TreeContextMenu({
  menu: { open, setOpen, at },
  group,
  onGroupColorChange,
  onDeleteGroup,
  cardIds,
  canAddGroup,
  onAddGroup,
}: {
  menu: ReturnType<typeof useTreeContextMenu>["menu"];
  /** The one `menu` opened over, unless it is gone. */
  group: TreeGroup | undefined;
  /** Gives it a dot of the color, or none. */
  onGroupColorChange: (group: TreeGroup, color: LevelColor | undefined) => void;
  onDeleteGroup: (group: TreeGroup) => void;
  cardIds: readonly string[];
  canAddGroup: boolean;
  /** Adds a group around the cards, or without any, with its corner at `at`, on the screen. */
  onAddGroup: (cardIds: readonly string[], at: Point) => void;
}) {
  return (
    // Not modal, so a right click elsewhere opens it there.
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger
        aria-hidden
        tabIndex={-1}
        nativeButton={false}
        render={<span />}
        className="pointer-events-none fixed"
        style={{ left: at.x, top: at.y }}
      />
      <DropdownMenuContent
        aria-label="Tree"
        sideOffset={0}
        className="w-auto min-w-44"
        finalFocus={() => (at.focused instanceof HTMLElement ? at.focused : false)}
      >
        {at.groupId === undefined && (
          <DropdownMenuItem disabled={!canAddGroup} onClick={() => onAddGroup(cardIds, at)}>
            {newGroupText(cardIds.length)}
          </DropdownMenuItem>
        )}
        {group !== undefined && (
          <>
            <GroupColorMenu
              group={group}
              onColorChange={(color) => onGroupColorChange(group, color)}
            />
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDeleteGroup(group)}>
              Delete group
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * An item leading to the colors for the dot by the name of `group`, whose own is picked when it has
 * a single one.
 */
function GroupColorMenu({
  group: { category, colors = [] },
  onColorChange,
}: {
  group: TreeGroup;
  onColorChange: (color: LevelColor | undefined) => void;
}) {
  const [color, ...others] = colors;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>Color</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-auto min-w-36">
        <ColorChoices
          color={category === undefined && others.length === 0 ? color : undefined}
          closeOnClick
          onColorChange={onColorChange}
        />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={category === undefined && color === undefined}
          onClick={() => onColorChange(undefined)}
        >
          No color
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

function newGroupText(cardCount: number): string {
  switch (cardCount) {
    case 0:
      return "New group...";
    case 1:
      return "New group with this card...";
    default:
      return `New group with ${cardCount} cards...`;
  }
}
