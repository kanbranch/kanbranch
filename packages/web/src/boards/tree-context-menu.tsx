import type { Column, LevelColor, TreeGroup } from "@kanbranch/api-client";
import { type MouseEvent, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CategoryDot } from "./category-dot";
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
 * Over the bar of a group, `group`, changes the color of the dot by its name, locks it or deletes it, keeping
 * its cards. Over a card, moves it to another column or
 * deletes it, with those selected if it is one of them. On the background, adds a card. Anywhere but on a bar, adds a group to the tree: around `cardIds`, those selected or the one
 * under the pointer, or without any, an empty one where the menu opened.
 */
export function TreeContextMenu({
  menu: { open, setOpen, at },
  group,
  onGroupColorChange,
  onLockGroup,
  onDeleteGroup,
  canAddCard,
  onAddCard,
  cardIds,
  columns,
  onMoveCards,
  onDeleteCards,
  canAddGroup,
  onAddGroup,
}: {
  menu: ReturnType<typeof useTreeContextMenu>["menu"];
  /** The one `menu` opened over, unless it is gone. */
  group: TreeGroup | undefined;
  /** Gives it a dot of the color, or none. */
  onGroupColorChange: (group: TreeGroup, color: LevelColor | undefined) => void;
  /** Locks it where it is with its cards, or unlocks it. */
  onLockGroup: (group: TreeGroup, locked: boolean) => void;
  onDeleteGroup: (group: TreeGroup) => void;
  canAddCard: boolean;
  /** Adds a card where the menu opened, `at` on the screen. */
  onAddCard: (at: Point) => void;
  cardIds: readonly string[];
  /** The columns the cards may go to. */
  columns: readonly ColumnChoice[];
  onMoveCards: (cardIds: readonly string[], columnId: string) => void;
  onDeleteCards: (cardIds: readonly string[]) => void;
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
        finalFocus={() => focusAfterClosing(at.focused)}
      >
        {at.groupId === undefined && at.cardId === undefined && (
          <DropdownMenuItem disabled={!canAddCard} onClick={() => onAddCard(at)}>
            Add card
          </DropdownMenuItem>
        )}
        {at.groupId === undefined && (
          <DropdownMenuItem disabled={!canAddGroup} onClick={() => onAddGroup(cardIds, at)}>
            {newGroupText(cardIds.length)}
          </DropdownMenuItem>
        )}
        {at.cardId !== undefined && cardIds.length > 0 && (
          <>
            <ColumnMenu columns={columns} onChoose={(columnId) => onMoveCards(cardIds, columnId)} />
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => onDeleteCards(cardIds)}>
              {cardIds.length === 1 ? "Delete card" : `Delete ${cardIds.length} cards`}
            </DropdownMenuItem>
          </>
        )}
        {group !== undefined && (
          <>
            <GroupColorMenu
              group={group}
              onColorChange={(color) => onGroupColorChange(group, color)}
            />
            <DropdownMenuItem onClick={() => onLockGroup(group, !group.locked)}>
              {group.locked ? "Unlock group" : "Lock group"}
            </DropdownMenuItem>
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
 * What gets the focus when the menu closes: `focused`, which had it before, or false for nothing.
 * The menu closes with an animation, by whose end what an item opened, such as a dialog, may have
 * the focus, and keeps it. The page's body stands for nothing: given it, Base UI focuses the
 * page's first link.
 */
function focusAfterClosing(focused: Element | null): HTMLElement | false {
  const { activeElement, body } = document;
  const movedOn =
    activeElement !== null &&
    activeElement !== body &&
    activeElement.closest("[role=menu]") === null;
  return !movedOn && focused instanceof HTMLElement && focused !== body ? focused : false;
}

/** A column cards may be moved to from the menu. */
export interface ColumnChoice {
  readonly column: Column;
  /** Whether all of the cards are in it. */
  readonly isCurrent: boolean;
  /** Whether the board's lock policy keeps any of them out of it. */
  readonly isClosed: boolean;
  /** Whether the tree hides its cards. */
  readonly isHidden: boolean;
}

/** An item leading to the columns the cards may go to. */
function ColumnMenu({
  columns,
  onChoose,
}: {
  columns: readonly ColumnChoice[];
  onChoose: (columnId: string) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>Change column</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-auto min-w-36 max-w-72">
        <DropdownMenuRadioGroup
          value={columns.find(({ isCurrent }) => isCurrent)?.column.id ?? ""}
          onValueChange={onChoose}
        >
          {columns.map(({ column, isClosed, isHidden }) => (
            <DropdownMenuRadioItem
              key={column.id}
              value={column.id}
              disabled={isClosed}
              closeOnClick
            >
              <CategoryDot category={column.category} />
              <span className="min-w-0 truncate">{column.name}</span>
              {isClosed && <span className="text-muted-foreground text-xs">Locked</span>}
              {isHidden && <span className="text-muted-foreground text-xs">Hidden</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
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
      return "New group";
    case 1:
      return "New group with this card";
    default:
      return `New group with ${cardCount} cards`;
  }
}
