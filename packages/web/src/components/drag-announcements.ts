import { Accessibility, type DragDropManager, defaultPreset } from "@dnd-kit/dom";
import { isSortable } from "@dnd-kit/dom/sortable";
import { useEffect, useRef, useState } from "react";

/** Words for what a list drags, so screen readers hear names where dnd-kit has only ids. */
export interface DragWords {
  /** What an item is called, e.g. `card "Ship"`. */
  readonly itemName: (id: string) => string;
  /** What a group of items is called, e.g. `column To do`, for lists in several groups. */
  readonly groupName?: (group: string) => string;
}

/** Where a dragged item is: its group's name, if any, and its position there, from 1. */
export interface DragPlace {
  readonly group: string | undefined;
  readonly position: number;
  readonly count: number;
}

/** Read out when an item that drags gets the focus. */
export const DRAG_INSTRUCTIONS =
  "To move it, press space, then the arrow keys. Press space again to drop it, or escape to cancel.";

export function pickedUpText(name: string, place: DragPlace): string {
  return `Picked up ${name}. ${placeText(place)}.`;
}

export function movedText(place: DragPlace): string {
  return `${placeText(place)}.`;
}

export function droppedText(name: string, place: DragPlace): string {
  return `Dropped ${name}. ${placeText(place)}.`;
}

export function canceledText(name: string): string {
  return `Canceled. Put ${name} back where it was.`;
}

function placeText({ group, position, count }: DragPlace): string {
  const spot = `position ${position} of ${count}`;
  return group === undefined ? capitalized(spot) : `${capitalized(group)}, ${spot}`;
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type AccessibilityOptions = NonNullable<ConstructorParameters<typeof Accessibility>[1]>;
type Announcements = NonNullable<AccessibilityOptions["announcements"]>;
type Draggable = Parameters<Announcements["dragstart"]>[0]["operation"]["source"];

/** Where `source` is now, among the sortables in its group, or undefined if it isn't one. */
function placeOf(
  source: Draggable,
  manager: DragDropManager,
  words: DragWords,
): DragPlace | undefined {
  if (source === null || !isSortable(source)) {
    return undefined;
  }
  const { group, index } = source;
  let count = 0;
  for (const draggable of manager.registry.draggables) {
    if (isSortable(draggable) && draggable.group === group) {
      count += 1;
    }
  }
  const groupName = group === undefined ? undefined : words.groupName?.(String(group));
  return { group: groupName, position: index + 1, count };
}

/**
 * The plugins for a `DragDropProvider` whose sortables are named with `words`: dnd-kit's own, with
 * announcements that say what moved and where it is. It reads `words` again on every
 * announcement, so names stay current, and gives the same array on every render, since the
 * provider sets its plugins up again whenever it gets another one.
 */
export function useDragAnnouncements(words: DragWords) {
  const latest = useRef(words);
  useEffect(() => {
    latest.current = words;
  });

  const [plugins] = useState(() => {
    const nameOf = (source: Draggable) =>
      source === null ? "the item" : latest.current.itemName(String(source.id));
    // Pointers move all the time: only a new position is worth saying.
    let lastPlace: string | undefined;
    const announcements: Announcements = {
      dragstart: ({ operation: { source } }, manager) => {
        const place = placeOf(source, manager, latest.current);
        lastPlace = place && movedText(place);
        return place && pickedUpText(nameOf(source), place);
      },
      // Said on moves, not on `dragover`: sortables only take their new order after it.
      dragmove: ({ operation: { source } }, manager) => {
        const place = placeOf(source, manager, latest.current);
        const text = place && movedText(place);
        if (text === lastPlace) {
          return undefined;
        }
        lastPlace = text;
        return text;
      },
      dragend: ({ operation: { source }, canceled }, manager) => {
        if (canceled) {
          return canceledText(nameOf(source));
        }
        const place = placeOf(source, manager, latest.current);
        return place && droppedText(nameOf(source), place);
      },
    };
    const announcing = Accessibility.configure({
      screenReaderInstructions: { draggable: DRAG_INSTRUCTIONS },
      announcements,
    });
    return [...defaultPreset.plugins.filter((plugin) => plugin !== Accessibility), announcing];
  });
  return plugins;
}
