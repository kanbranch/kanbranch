import { PointerActivationConstraints } from "@dnd-kit/dom";
import { DragDropProvider, type DragEndEvent, KeyboardSensor, PointerSensor } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { GripVerticalIcon, PinIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";
import type { AccountPreference } from "@/preferences/preferences";
import { usePreference, usePreferencesLoaded } from "@/preferences/use-preference";
import { useDragAnnouncements } from "./drag-announcements";
import { IconButton } from "./icon-button";
import { VIEWS, type View } from "./list-controls";
import {
  idsFromStorage,
  type Listed,
  type ListSort,
  orderAfterDrag,
  pinnedFirst,
  sortFromStorage,
  sortItems,
  storedIds,
  storedSort,
} from "./list-order";
import { useStoredValue } from "./use-stored-value";

/**
 * Cards are mostly links, so links start a drag here, once the pointer moves; a press that stays
 * in place still follows them. Touch has to hold first, or the page couldn't scroll.
 */
const DRAG_SENSORS = [
  PointerSensor.configure({
    activatorElements: (source) => [source.element],
    preventActivation: ({ target }, { handle }) => {
      const button = target instanceof Element ? target.closest("button") : null;
      return button !== null && button !== handle;
    },
    activationConstraints: ({ pointerType }) => [
      pointerType === "touch"
        ? new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })
        : new PointerActivationConstraints.Distance({ value: 5 }),
    ],
  }),
  KeyboardSensor,
];

/**
 * Where a list keeps its viewer's choices: the sort and the view in this browser, under these
 * `localStorage` keys, and the order and the pins on their account.
 */
export interface ListStorageKeys {
  readonly sort: string;
  readonly view: string;
  /** The order the viewer dragged the items into. */
  readonly order: AccountPreference;
  readonly pinned: AccountPreference;
}

/** How a list's viewer chose to see it, and the ways to change that. */
export interface ListArrangement<Item extends Listed> {
  readonly sort: ListSort;
  readonly changeSort: (sort: ListSort) => void;
  readonly view: View;
  readonly changeView: (view: View) => void;
  readonly isPinned: (id: string) => boolean;
  readonly changePinned: (id: string, pin: boolean) => void;
  /** The items in the chosen order, pinned ones first. */
  readonly arranged: readonly Item[];
  /**
   * Whether the account's order and pins have come, or failed to: until then, `arranged` may
   * change when they do.
   */
  readonly loaded: boolean;
  /**
   * Switches to the viewer's own order, with the item at `from` among those `shown` dropped at
   * `to`. Items a search leaves out keep their places.
   */
  readonly move: (shown: readonly Item[], from: number, to: number) => void;
}

function viewFromStorage(stored: string | null): View {
  return VIEWS.find((view) => view === stored) ?? "grid";
}

/**
 * The sort, view, own order and pins of a list, such as the home page's workspaces, kept where
 * `keys` say.
 */
export function useListArrangement<Item extends Listed>(
  items: readonly Item[],
  keys: ListStorageKeys,
): ListArrangement<Item> {
  const [sort, setSort] = useStoredValue(keys.sort, sortFromStorage, storedSort);
  const [view, changeView] = useStoredValue(keys.view, viewFromStorage, String);
  const [manualOrder, setManualOrder] = usePreference(keys.order, idsFromStorage, storedIds);
  const [pinned, setPinned] = usePreference(keys.pinned, idsFromStorage, storedIds);
  const loaded = usePreferencesLoaded();
  const arranged = pinnedFirst(sortItems(items, sort, manualOrder), pinned);
  const arrangedIds = arranged.map(({ id }) => id);

  function changeSort(next: ListSort): void {
    if (next.key === "manual" && manualOrder.length === 0) {
      // Nothing was dragged yet: the viewer's own order starts as what is on the page.
      setManualOrder(arrangedIds);
    }
    setSort(next);
  }

  function changePinned(id: string, pin: boolean): void {
    const others = pinned.filter((pinnedId) => pinnedId !== id);
    setPinned(pin ? [...others, id] : others);
  }

  function move(shown: readonly Item[], from: number, to: number): void {
    const shownIds = shown.map(({ id }) => id);
    setManualOrder(orderAfterDrag(arrangedIds, shownIds, from, to));
    setSort({ ...sort, key: "manual" });
  }

  return {
    sort,
    changeSort,
    view,
    changeView,
    isPinned: (id) => pinned.includes(id),
    changePinned,
    arranged,
    loaded,
    move,
  };
}

/**
 * A list whose items, `ArrangedItem`s, are dragged into the viewer's own order: a grid of cards,
 * or rows, as `view` says.
 */
export function ArrangedList({
  label,
  view,
  gridRows,
  itemName,
  onMove,
  children,
}: {
  label: string;
  view: View;
  /** The height of the grid's rows, e.g. `auto-rows-[minmax(96px,auto)]`. */
  gridRows: string;
  /** What an item is called, for screen readers while it is dragged, e.g. `board "Plans"`. */
  itemName: (id: string) => string;
  /** An item dragged from `from` among those shown to `to`. */
  onMove: (from: number, to: number) => void;
  children: ReactNode;
}) {
  const plugins = useDragAnnouncements({ itemName });

  function drop({ canceled, operation: { source } }: DragEndEvent): void {
    if (!canceled && isSortable(source) && source.index !== source.initialIndex) {
      onMove(source.initialIndex, source.index);
    }
  }

  return (
    <DragDropProvider sensors={DRAG_SENSORS} plugins={plugins} onDragEnd={drop}>
      <ul
        aria-label={label}
        data-view={view}
        // The row left empty after the last is deliberate: the page doesn't end at a card.
        className={cn(
          "grid after:col-span-full after:content-['']",
          view === "grid"
            ? cn(gridRows, "grid-cols-1 gap-4 @md:grid-cols-2 @2xl:grid-cols-3")
            : "auto-rows-[minmax(56px,auto)] gap-2",
        )}
      >
        {children}
      </ul>
    </DragDropProvider>
  );
}

/**
 * What makes an item of an `ArrangedList` drag: `ref` goes on its element, `handleRef` on its
 * `ItemActions`. Pinned items move among the pinned ones, the others among the others.
 */
export function useArrangedItem(id: string, index: number, pinned: boolean) {
  const group = pinned ? "pinned" : "unpinned";
  return useSortable({ id, index, type: group, accept: group });
}

/** The classes of an item's element: `ItemActions` shows when it is pointed at or focused. */
export const ARRANGED_ITEM = "group/item relative min-w-0 cursor-grab select-none";

const ACTION_CLASS =
  "size-6 rounded-md text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5";

/** Shown while the item is pointed at or holds the focus, and always on touch screens. */
const REVEALED_CLASS =
  "opacity-0 group-focus-within/item:opacity-100 group-hover/item:opacity-100 pointer-coarse:opacity-100";

/** An item's grip, which also moves it with the keyboard, and its pin. */
export function ItemActions({
  name,
  handleRef,
  pinned,
  onPinnedChange,
  className,
}: {
  /** The item's name, for the buttons' labels. */
  name: string;
  handleRef: Ref<HTMLButtonElement>;
  pinned: boolean;
  onPinnedChange: (pinned: boolean) => void;
  className?: string;
}) {
  return (
    <div className={cn("relative -mr-1.5 flex shrink-0 items-center", className)}>
      <IconButton
        ref={handleRef}
        variant="ghost"
        label={`Move ${name}`}
        className={cn(ACTION_CLASS, REVEALED_CLASS, "cursor-grab")}
      >
        <GripVerticalIcon aria-hidden />
      </IconButton>
      <IconButton
        variant="ghost"
        label={pinned ? `Unpin ${name}` : `Pin ${name} to the top`}
        className={cn(ACTION_CLASS, pinned ? "text-foreground" : REVEALED_CLASS)}
        onClick={() => onPinnedChange(!pinned)}
      >
        <PinIcon aria-hidden className={cn(pinned && "fill-current")} />
      </IconButton>
    </div>
  );
}
