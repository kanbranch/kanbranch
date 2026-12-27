import type { TreeGroup } from "@kanbranch/api-client";
import { useReactFlow } from "@xyflow/react";
import { LockIcon } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type PointerEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { NameField } from "@/components/name-field";
import type { Side } from "@/components/window-position";
import { cn } from "@/lib/utils";
import { CategoryDot } from "./category-dot";
import { ColorDot } from "./level-colors";
import { MAX_GROUP_NAME_LENGTH, stackedGroups } from "./tree-groups";
import type { Point } from "./tree-shape";
import { TREE_GRID } from "./tree-spots";
import type { GroupMoves } from "./use-group-moves";

/** How far the pointer slips, on the screen, before a press is a drag. */
const DRAG_THRESHOLD_PX = 5;

const ARROW_STEPS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -TREE_GRID, y: 0 },
  ArrowRight: { x: TREE_GRID, y: 0 },
  ArrowUp: { x: 0, y: -TREE_GRID },
  ArrowDown: { x: 0, y: TREE_GRID },
};

/** The edges and corners that resize a group, but for its bottom right corner, a button. */
const EDGES: readonly { side: Side; className: string }[] = [
  { side: { x: 0, y: -1 }, className: "inset-x-3 -top-1 h-2 cursor-ns-resize" },
  { side: { x: 0, y: 1 }, className: "inset-x-3 -bottom-1 h-2 cursor-ns-resize" },
  { side: { x: -1, y: 0 }, className: "inset-y-3 -left-1 w-2 cursor-ew-resize" },
  { side: { x: 1, y: 0 }, className: "inset-y-3 -right-1 w-2 cursor-ew-resize" },
  { side: { x: -1, y: -1 }, className: "-top-1 -left-1 size-4 cursor-nwse-resize" },
  { side: { x: 1, y: -1 }, className: "-top-1 -right-1 size-4 cursor-nesw-resize" },
  { side: { x: -1, y: 1 }, className: "-bottom-1 -left-1 size-4 cursor-nesw-resize" },
];
const BOTTOM_RIGHT: Side = { x: 1, y: 1 };

/** What a press in a group's bar uses instead of dragging the group. */
const GROUP_ACTION = "data-group-action";

/** Holds the group's id on its bar, whose right click opens the group's menu. */
export const GROUP_BAR = "data-group-bar";

function isGroupAction(target: EventTarget): boolean {
  return target instanceof Element && target.closest(`[${GROUP_ACTION}]`) !== null;
}

/**
 * The groups the tree shows behind its cards, or its lanes, which are the same: a named box each. Its
 * bar drags it with the cards in it and brings it to the front (`onRaise`), its edges resize it, a double click on it renames it in
 * place, and a right click on it opens its menu (`TreeContextMenu`). The arrow keys move and resize it on its name and its bottom right corner. A locked one only shows a lock
 * by its name instead of moving or resizing. In drag mode (not
 * `editable`), they only show.
 */
export function TreeGroupBoxes({
  moves,
  editable,
  onRaise,
}: {
  moves: GroupMoves;
  editable: boolean;
  onRaise: (id: string) => void;
}) {
  // Stacked by z-index, always in the same order in the page: an element that moves there loses
  // the pointer that drags it, and the focus.
  const stacked = stackedGroups(moves.shown).map((group, level) => ({ group, level }));
  stacked.sort((one, other) =>
    one.group.id.localeCompare(other.group.id, undefined, { numeric: true }),
  );
  return stacked.map(({ group, level }) => (
    <GroupBox
      key={group.id}
      group={group}
      level={level}
      onRaise={() => onRaise(group.id)}
      moves={moves}
      editable={editable}
      onRename={(name) => moves.rename(group, name)}
    />
  ));
}

function GroupBox({
  group,
  level,
  moves,
  editable,
  onRaise,
  onRename,
}: {
  group: TreeGroup;
  /** Its place in the stack: higher ones are in front. */
  level: number;
  moves: GroupMoves;
  editable: boolean;
  onRaise: () => void;
  onRename: (name: string) => void;
}) {
  const { name, x, y, width, height, category, colors = [], locked = false } = group;
  // The group as it was before the drag or the keys that change it, which count from there.
  const start = useRef(group);
  const dragging = useDragHandlers(moves);
  const [editing, setEditing] = useState(false);
  const nameButton = useRef<HTMLButtonElement>(null);

  function startEditing({ target }: MouseEvent): void {
    if (!isGroupAction(target)) {
      setEditing(true);
    }
  }

  /** Closes the name's field, with the group's new name or undefined to keep the one it has. */
  function finishEditing(newName: string | undefined, byKey: boolean): void {
    flushSync(() => setEditing(false));
    if (byKey) {
      nameButton.current?.focus();
    }
    if (newName !== undefined) {
      onRename(newName);
    }
  }

  /** Changes the group with the arrow keys, by `act`, or gives the change up with Escape. */
  function onArrowKey(event: KeyboardEvent, act: (by: Point) => void): void {
    const step = ARROW_STEPS[event.key];
    if (event.key === "Escape" && moves.isMoving) {
      event.stopPropagation();
      moves.cancel();
    } else if (step !== undefined) {
      event.preventDefault();
      if (!moves.isMoving) {
        start.current = group;
      }
      moves.nudge(step, act);
    }
  }

  const begin = () => {
    start.current = group;
  };
  const raise = () => {
    begin();
    onRaise();
  };
  const resizeTo = (side: Side) => (by: Point) => moves.resize(start.current, side, by);
  const moveTo = (by: Point) => moves.move(start.current, by);
  const interactive = editable && "pointer-events-auto";

  return (
    <section
      aria-label={`Group ${name}`}
      data-moving={moves.isMoving ? "" : undefined}
      className="tree-lane pointer-events-none absolute top-0 left-0 rounded-2xl border bg-muted/40"
      style={{ transform: `translate(${x}px, ${y}px)`, width, height, zIndex: level }}
    >
      <div
        className={cn(
          "nopan flex h-10 touch-none items-center gap-1 rounded-t-2xl pr-2 pl-2.5",
          interactive,
          editable && !locked && "cursor-move",
        )}
        {...(editable && { [GROUP_BAR]: group.id })}
        {...(editable && dragging(raise, moveTo))}
        // The bar captures the pointer for drags, so it gets the name's double clicks too.
        {...(editable && { onDoubleClick: startEditing })}
      >
        {(category !== undefined || colors.length > 0) && (
          <span className="-mr-1 flex shrink-0 items-center gap-0.5 pl-1.5">
            {category !== undefined && <CategoryDot category={category} />}
            {colors.map((color, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two tags may share a color.
              <ColorDot key={index} color={color} className="size-2" />
            ))}
          </span>
        )}
        {editable ? (
          editing ? (
            <span className="flex min-w-0" {...{ [GROUP_ACTION]: "" }}>
              <NameField
                label="Group name"
                name={name}
                maxLength={MAX_GROUP_NAME_LENGTH}
                className="field-sizing-content min-w-16 max-w-full font-medium"
                onDone={finishEditing}
              />
            </span>
          ) : (
            <button
              ref={nameButton}
              type="button"
              title={
                locked
                  ? "Locked: right-click to unlock it, or double-click to rename it."
                  : "Drag to move the group with its cards, or double-click to rename it. The arrow keys move it, and Enter renames it."
              }
              className="min-w-0 cursor-[inherit] select-none truncate rounded-sm px-1.5 font-medium text-muted-foreground text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onKeyDown={(event) => onArrowKey(event, moveTo)}
              // Presses of Enter or Space count no clicks.
              onClick={({ detail }) => detail === 0 && setEditing(true)}
            >
              {name}
            </button>
          )
        ) : (
          <span className="min-w-0 truncate px-1.5 font-medium text-muted-foreground text-sm">
            {name}
          </span>
        )}
        {locked && (
          <LockIcon
            role="img"
            aria-label="Locked"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
      </div>
      {editable && !locked && (
        <>
          {EDGES.map(({ side, className }) => (
            <div
              key={`${side.x},${side.y}`}
              aria-hidden
              className={cn("nopan absolute touch-none", interactive, className)}
              {...dragging(begin, resizeTo(side))}
            />
          ))}
          <button
            type="button"
            aria-label={`Resize group ${name}`}
            title="Drag to resize the group, or use the arrow keys"
            className={cn(
              "nopan absolute -right-1 -bottom-1 size-5 cursor-nwse-resize touch-none rounded-br-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
              interactive,
            )}
            onKeyDown={(event) => onArrowKey(event, resizeTo(BOTTOM_RIGHT))}
            {...dragging(begin, resizeTo(BOTTOM_RIGHT))}
          />
        </>
      )}
    </section>
  );
}

/**
 * Returns handlers that make an element drag: `begin` runs on a press of the left button, `act`
 * with how far the pointer went from there, in the tree's pixels, and letting go saves the change.
 */
function useDragHandlers(moves: GroupMoves) {
  const { getZoom } = useReactFlow();
  const drag = useRef<{ readonly from: Point; moved: boolean }>(undefined);

  function end(): boolean {
    const moved = drag.current?.moved === true;
    drag.current = undefined;
    return moved;
  }

  return (begin: () => void, act: (by: Point) => void) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || isGroupAction(event.target)) {
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { from: { x: event.clientX, y: event.clientY }, moved: false };
      begin();
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (drag.current === undefined) {
        return;
      }
      const { from } = drag.current;
      const by = { x: event.clientX - from.x, y: event.clientY - from.y };
      if (!drag.current.moved && Math.hypot(by.x, by.y) < DRAG_THRESHOLD_PX) {
        return;
      }
      drag.current.moved = true;
      const zoom = getZoom();
      act({ x: by.x / zoom, y: by.y / zoom });
    },
    onPointerUp: () => {
      if (end()) {
        void moves.drop();
      }
    },
    onPointerCancel: () => {
      if (end()) {
        moves.cancel();
      }
    },
  });
}
