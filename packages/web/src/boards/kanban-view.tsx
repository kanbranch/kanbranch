import { CollisionPriority } from "@dnd-kit/abstract";
import { PointerActivationConstraints } from "@dnd-kit/dom";
import {
  DragDropProvider,
  KeyboardSensor,
  PointerSensor,
  useDragOperation,
  useDroppable,
} from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import type { BoardDetail, Column } from "@kanbranch/api-client";
import { ApiError, PROBLEM_TYPES } from "@kanbranch/api-client";
import { PlusIcon, Settings2Icon } from "lucide-react";
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmDialog } from "@/components/confirm-button";
import { type CoveredEdges, useReadCoveredEdges } from "@/components/content-area";
import { useDragAnnouncements } from "@/components/drag-announcements";
import { Markdown } from "@/components/markdown";
import { NameForm } from "@/components/name-form";
import { badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useDragPan } from "@/components/use-drag-pan";
import { useReturnFocus } from "@/components/use-return-focus";
import { useStoredValue } from "@/components/use-stored-value";
import type { Rect } from "@/components/window-position";
import { cn } from "@/lib/utils";
import { usePreference } from "@/preferences/use-preference";
import { mouseButtonOf, useKeyBindings } from "@/settings/key-bindings";
import { TagChips } from "@/tags/tag-chips";
import { type TagFilter, withTagFilter } from "@/tags/tags";
import { BOARD_VIEW_MARK, cardElementIn, cardMark } from "./blocker-lines";
import {
  boardLanes,
  type CardTile,
  cardTiles,
  type Lane,
  placedCard,
  titleOf,
} from "./board-lanes";
import { sortingStep, sortingTransition } from "./board-undo";
import { EditCardButton, ShowCardProvider, useEditCard } from "./card-actions";
import { cardCollision, columnCollision } from "./card-collisions";
import { isPendingCard, MAX_TITLE_LENGTH, pendingCardId } from "./card-edits";
import { type CardPlacement, hasCard, mayDropInto } from "./card-moves";
import { CardNumber } from "./card-number";
import { CategoryDot } from "./category-dot";
import { PENDING_COLUMN_ID } from "./column-edits";
import { LaneSortMenu, laneSortText } from "./lane-sort-menu";
import {
  type CardDrop,
  CUSTOM_ORDER,
  isSorted,
  type LaneSort,
  laneSortOf,
  laneSortsFromStorage,
  laneSortsKey,
  storedLaneSorts,
  withLaneSort,
} from "./lane-sorts";
import {
  clampWidth,
  laneWidthsFromStorage,
  storedLaneWidths,
  type WidthLimits,
  widthAfterKey,
  withLaneWidth,
} from "./lane-widths";
import { LevelChips } from "./level-chips";
import { LockMark } from "./lock-mark";
import { useRevealMatch, useSearchMark, useShownOrder } from "./search-marks";
import { clearShift, motionAllowed, outlineCard, pointOutCard } from "./show-card";
import { useUndoHistory } from "./undo-history";
import { useCardDrag } from "./use-card-drag";
import { useCreateCard } from "./use-card-edits";
import { useArrangeCards, useMoveCard, warnStillLocked } from "./use-move-card";
import { useRevealOpenedCard } from "./use-reveal-opened-card";
import { useBoardViewMemory } from "./view-memory";

/** Draggable type of cards, so lanes only take cards. */
const CARD = "card";

/**
 * A card is the handle of its list item, so that it takes the focus and the drag's attributes,
 * and dnd-kit starts a mouse drag at once on a press inside a handle, buttons included. These
 * keep buttons for clicks and wait for the pointer to move or hold, as without a handle.
 */
const CARD_SENSORS = [
  PointerSensor.configure({
    preventActivation: ({ target }) =>
      target instanceof Element && target.closest("button") !== null,
    activationConstraints: ({ pointerType }) =>
      pointerType === "touch"
        ? [new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })]
        : [
            new PointerActivationConstraints.Delay({ value: 200, tolerance: 10 }),
            new PointerActivationConstraints.Distance({ value: 5 }),
          ],
  }),
  KeyboardSensor,
];

/** Whether a dragged card may be dropped into a lane. */
type DropCheck = (cardId: string) => boolean;

type ArrangeDrop = Extract<CardDrop, { kind: "arrange" }>;

/** The question a card dropped in a sorted column asks, and how it is answered. */
interface ArrangeQuestion extends ArrangeDrop {
  readonly open: boolean;
  /** Takes the column's new order, or undefined to leave it as it was. */
  readonly answer: (cardIds: readonly string[] | undefined) => void;
}

/**
 * Kanban view of a board. Cards move by drag and drop, with the mouse, touch or keyboard;
 * a lane that the board's lock policy closes to a locked card refuses it while dragging.
 * A double click on a card edits it, and a card added at a lane's foot is scrolled into sight and
 * outlined. Columns are added and changed in a window, and resized from the gap after them.
 * Each column's cards can be sorted for the viewer, by date or level, instead of their custom
 * order; this browser remembers the sorts, per board, and the viewer's account the widths.
 * Rearranging a sorted column's cards asks first, then makes the order shown its custom order and
 * stops sorting it. While the page searches, the cards it doesn't find fade, and the match it is
 * on is outlined and scrolled into sight. Cards `tagFilter` doesn't show are left out: cards
 * dropped among those shown go before the next one shown, and new cards get the tags it keeps.
 */
export function KanbanView({
  board,
  tagFilter,
  onEditColumn,
}: {
  board: BoardDetail;
  tagFilter: TagFilter;
  /** Opens the window that changes the column `columnId`, or adds one when it is undefined. */
  onEditColumn: (columnId: string | undefined) => void;
}) {
  const shownBoard = useMemo(() => withTagFilter(board, tagFilter), [board, tagFilter]);
  const moveCard = useMoveCard(board.id);
  const arrangeCards = useArrangeCards(board.id);
  const [arranging, setArranging] = useState<ArrangeQuestion | undefined>(undefined);

  async function place(placement: CardPlacement): Promise<void> {
    const title = titleOf(board, placement.cardId);
    try {
      const moved = await moveCard.mutateAsync(placement);
      if (moved.warnings.length > 0) {
        warnStillLocked(title);
      }
    } catch (error) {
      if (error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.cardLocked) {
        toast.error(`"${title}" is locked.`, {
          description: "Finish what it waits on before moving it forward.",
        });
      } else {
        toast.error(`Could not move "${title}".`, {
          description: errorMessage(error),
        });
      }
    }
  }

  const undoHistory = useUndoHistory();
  const [laneSorts, setLaneSorts] = useStoredValue(
    laneSortsKey(board.id),
    laneSortsFromStorage,
    storedLaneSorts,
  );

  /**
   * Asks whether the order shown in a sorted column replaces its custom order. If so, the API
   * takes it, and the column then shows its custom order, which is now the same.
   */
  async function arrange(drop: ArrangeDrop): Promise<void> {
    const cardIds = await new Promise<readonly string[] | undefined>((answer) =>
      setArranging({ ...drop, open: true, answer }),
    );
    setArranging((question) => question && { ...question, open: false });
    if (cardIds === undefined) {
      return;
    }
    try {
      await arrangeCards.mutateAsync({ columnId: drop.columnId, cardIds });
      const sort = laneSortOf(laneSorts, drop.columnId);
      setLaneSorts(withLaneSort(laneSorts, columnIds, drop.columnId, CUSTOM_ORDER));
      // One drop, one undo: the column goes back to its order and its sort together.
      undoHistory?.join(board.id, [sortingTransition(drop.columnId, sort, CUSTOM_ORDER)]);
    } catch (error) {
      toast.error(`Could not move "${titleOf(board, drop.cardId)}".`, {
        description: errorMessage(error),
      });
    }
  }

  function changeSort(columnId: string, sort: LaneSort): void {
    const before = laneSortOf(laneSorts, columnId);
    setLaneSorts(withLaneSort(laneSorts, columnIds, columnId, sort));
    undoHistory?.record(board.id, sortingStep(board, columnId, before, sort));
  }

  const { order, handlers } = useCardDrag(shownBoard, laneSorts, (drop) =>
    drop.kind === "move" ? place(drop.placement) : arrange(drop),
  );
  const plugins = useDragAnnouncements({
    itemName: (cardId) => `card "${titleOf(board, cardId)}"`,
    groupName: (columnId) =>
      `column ${board.columns.find(({ id }) => id === columnId)?.name ?? "that was deleted"}`,
  });
  const columnIds = board.columns.map(({ id }) => id);
  const [laneWidths, setLaneWidths] = usePreference(
    {
      owner: { kind: "board", boardId: board.id },
      name: "column-widths",
      browserKey: `kanbranch-lane-widths-${board.id}`,
    },
    laneWidthsFromStorage,
    storedLaneWidths,
  );
  const view = useRef<HTMLDivElement>(null);
  const memory = useBoardViewMemory();
  // Scrolled as the viewer left it, e.g. before switching to the tree and back.
  useLayoutEffect(() => {
    if (view.current !== null && memory !== null) {
      view.current.scrollLeft = memory.kanbanScrollOf(board.id);
    }
  }, [memory, board.id]);
  const readCoveredEdges = useReadCoveredEdges();
  const panHandlers = useDragPan(mouseButtonOf(useKeyBindings().panInKanban));
  const showCard = useCallback((cardId: string) => {
    const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
    if (card !== undefined) {
      pointOutCard(card, card);
      scrollIntoSight(card);
    }
  }, []);
  const pointOutWhenShown = usePointOutWhenShown(view, board);
  const tiles = useMemo(() => cardTiles(board), [board]);
  const lanes = boardLanes(board, order, tiles);
  useShownOrder(lanes.flatMap(({ tiles }) => tiles.map(({ card }) => card.id)));
  useRevealMatch((cardId) => {
    const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
    if (card !== undefined) {
      scrollIntoSight(card);
    }
  });
  useRevealOpenedCard(board.id, (cardId, windowRect) => {
    const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
    if (view.current !== null && card !== undefined) {
      scrollBeside(view.current, card, readCoveredEdges(), windowRect);
    }
    return card;
  });

  return (
    <DragDropProvider {...handlers} sensors={CARD_SENSORS} plugins={plugins}>
      <ShowCardProvider showCard={showCard}>
        <div
          ref={view}
          {...BOARD_VIEW_MARK}
          {...panHandlers}
          onScroll={(event) =>
            memory?.rememberKanbanScroll(board.id, event.currentTarget.scrollLeft)
          }
          className="kanban-lanes scroll-fade-x flex min-h-0 flex-1 items-start gap-(--lane-gap) overflow-x-auto py-(--ws-bar-top) pr-(--ws-bar-top) data-panning:cursor-grabbing"
        >
          {lanes.map((lane) => (
            <LaneView
              key={lane.column.id}
              board={board}
              lane={lane}
              sort={laneSortOf(laneSorts, lane.column.id)}
              onSortChange={(sort) => changeSort(lane.column.id, sort)}
              pointOutWhenShown={pointOutWhenShown}
              newCardTags={tagFilter.kept}
              onEdit={() => onEditColumn(lane.column.id)}
              width={laneWidths[lane.column.id]}
              onWidthChange={(width) =>
                setLaneWidths(withLaneWidth(laneWidths, columnIds, lane.column.id, width))
              }
            />
          ))}
          <Button
            variant="ghost"
            className="w-(--lane-width) shrink-0 justify-start text-muted-foreground"
            onClick={() => onEditColumn(undefined)}
          >
            <PlusIcon data-icon="inline-start" aria-hidden />
            Add column
          </Button>
        </div>
      </ShowCardProvider>
      {arranging !== undefined && (
        <ConfirmDialog
          open={arranging.open}
          onOpenChange={(open) => {
            if (!open) {
              arranging.answer(undefined);
            }
          }}
          title="Replace the custom order?"
          description={arrangeText(board, arranging, laneSortOf(laneSorts, arranging.columnId))}
          confirmLabel="Replace order"
          onConfirm={() =>
            arranging.answer(
              (order[arranging.columnId] ?? []).filter((cardId) => !isPendingCard(cardId)),
            )
          }
        />
      )}
    </DragDropProvider>
  );
}

/** What rearranging a sorted column does, in words. */
function arrangeText(
  board: BoardDetail,
  { cardId, columnId }: ArrangeDrop,
  sort: LaneSort,
): string {
  const column = board.columns.find(({ id }) => id === columnId)?.name ?? "The column";
  return `"${column}" is sorted by ${laneSortText(sort).toLowerCase()}. Dropping "${titleOf(board, cardId)}" there replaces the column's custom order, which everyone on the board shares, with the order shown, and switches the column to custom order.`;
}

/** Scrolls the board and the card's column, as little as they need, to bring `card` into sight. */
function scrollIntoSight(card: HTMLElement): void {
  card.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: motionAllowed() ? "smooth" : "instant",
  });
}

/**
 * Scrolls the kanban `board` and the column of `card`, a card on it, to bring the card into sight
 * clear of the window at `windowRect`, as far as the board scrolls.
 */
function scrollBeside(
  board: HTMLElement,
  card: HTMLElement,
  covered: CoveredEdges,
  windowRect: Rect | undefined,
): void {
  const boardBox = board.getBoundingClientRect();
  const left = Math.max(boardBox.left, covered.left);
  const area = { x: left, y: boardBox.top, width: boardBox.right - left, height: boardBox.height };
  const cardBox = card.getBoundingClientRect();
  // Where scrolling it into sight, as little as it takes, leaves it.
  const inSight = {
    x: clamp(cardBox.x, area.x, area.x + area.width - cardBox.width),
    y: clamp(cardBox.y, area.y, area.y + area.height - cardBox.height),
    width: cardBox.width,
    height: cardBox.height,
  };
  const shift = clearShift(area, windowRect, inSight);
  scrollIntoSight(card);
  if (shift !== 0) {
    board.scrollTo({
      left: board.scrollLeft + cardBox.x - inSight.x - shift,
      behavior: motionAllowed() ? "smooth" : "instant",
    });
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Brings new cards into sight in the kanban `view` and outlines them, leaving the focus in the
 * field they are typed in. Returns the function that names the card to wait for: a new card's
 * stand-in, then the card the API made in its place, which is outlined again as it replaces it.
 */
function usePointOutWhenShown(
  view: RefObject<HTMLElement | null>,
  board: BoardDetail,
): (cardId: string) => void {
  const [awaitedCardId, setAwaitedCardId] = useState<string | undefined>(undefined);
  const shownCardId =
    awaitedCardId !== undefined && hasCard(board, awaitedCardId) ? awaitedCardId : undefined;

  useLayoutEffect(() => {
    if (shownCardId === undefined) {
      return;
    }
    const card = view.current === null ? undefined : cardElementIn(view.current, shownCardId);
    if (card !== undefined) {
      outlineCard(card);
      scrollIntoSight(card);
    }
    setAwaitedCardId(undefined);
  }, [view, shownCardId]);

  return setAwaitedCardId;
}

function LaneView({
  board,
  lane: { column, tiles },
  sort,
  onSortChange,
  pointOutWhenShown,
  newCardTags,
  onEdit,
  width,
  onWidthChange,
}: {
  board: BoardDetail;
  lane: Lane;
  /** How the viewer sorted the column's cards. */
  sort: LaneSort;
  onSortChange: (sort: LaneSort) => void;
  /** Brings a card into sight and outlines it once the board shows it. */
  pointOutWhenShown: (cardId: string) => void;
  /** The tags of the cards added at its foot. */
  newCardTags: ReadonlySet<string>;
  /** Opens the column's settings. */
  onEdit: () => void;
  /** The width the viewer gave the column, in px, or undefined for the default. */
  width: number | undefined;
  onWidthChange: (width: number | undefined) => void;
}) {
  const headingId = `column-${column.id}`;
  const [draggedWidth, setDraggedWidth] = useState<number | undefined>(undefined);
  const memory = useBoardViewMemory();
  const cardList = useRef<HTMLOListElement>(null);
  // Scrolled as the viewer left it, e.g. before switching to the tree and back.
  useLayoutEffect(() => {
    if (cardList.current !== null && memory !== null) {
      cardList.current.scrollTop = memory.columnScrollOf(column.id);
    }
  }, [memory, column.id]);
  const shownWidth = draggedWidth ?? width;
  // The same between renders, so a drag only renders the cards it moves again.
  const accepts = useCallback<DropCheck>(
    (cardId) => mayDropInto(board, cardId, column.id),
    [board, column.id],
  );
  const holds = useCallback(
    (cardId: string) => placedCard(board, cardId)?.column.id === column.id,
    [board, column.id],
  );
  const { ref } = useDroppable({
    id: column.id,
    type: "column",
    accept: (source) => source.type === CARD && accepts(String(source.id)),
    collisionDetector: columnCollision,
    collisionPriority: CollisionPriority.Low,
  });
  const { source } = useDragOperation();
  const closed = source?.type === CARD && !accepts(String(source.id));
  const sorted = isSorted(sort);

  return (
    <section
      ref={ref}
      data-slot="lane"
      aria-labelledby={headingId}
      className={cn(
        "glass-sidebar glass-lane relative flex max-h-full w-(--lane-width) min-w-(--lane-min-width) max-w-(--lane-max-width) shrink-0 flex-col gap-2 p-2 transition-opacity",
        closed && "opacity-50",
      )}
      style={shownWidth === undefined ? undefined : { ...laneWidthToken(shownWidth) }}
    >
      <header className="flex items-center gap-2 px-1 py-0.5">
        <CategoryDot category={column.category} />
        <h2 id={headingId} title={column.name} className="min-w-0 truncate font-medium text-sm">
          {column.name}
        </h2>
        <span className="ml-auto text-muted-foreground text-xs">{tiles.length}</span>
        <LaneSortMenu
          columnName={column.name}
          sort={sort}
          onSortChange={onSortChange}
          disabled={column.id === PENDING_COLUMN_ID}
        />
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Settings of column ${column.name}`}
          className="text-muted-foreground"
          disabled={column.id === PENDING_COLUMN_ID}
          onClick={onEdit}
        >
          <Settings2Icon aria-hidden />
        </Button>
      </header>
      {closed && (
        <p className="px-1 text-muted-foreground text-xs">Locked cards can't move here.</p>
      )}
      {/* Padded by the width of the cards' outline, which its scrolling would cut off. Positioned,
          so what its cards position, such as labels for screen readers, scrolls inside it instead
          of making the board taller. */}
      <ol
        ref={cardList}
        onScroll={(event) => memory?.rememberColumnScroll(column.id, event.currentTarget.scrollTop)}
        className="scroll-fade-y relative -m-px flex min-h-12 flex-col gap-2 overflow-y-auto p-px"
      >
        {tiles.map((tile, index) => (
          <CardTileView
            key={tile.card.id}
            tile={tile}
            index={index}
            columnId={column.id}
            accepts={accepts}
            holds={holds}
            sorted={sorted}
          />
        ))}
      </ol>
      {column.id !== PENDING_COLUMN_ID && (
        <>
          <AddCard column={column} tagIds={newCardTags} pointOutWhenShown={pointOutWhenShown} />
          <LaneResizer
            columnName={column.name}
            width={shownWidth}
            onDrag={setDraggedWidth}
            onResize={(resized) => {
              setDraggedWidth(undefined);
              onWidthChange(resized);
            }}
          />
        </>
      )}
    </section>
  );
}

/** A column's width as the token its styles size it by. */
function laneWidthToken(width: number): Readonly<Record<`--lane-${string}`, string>> {
  return { "--lane-width": `${width}px` };
}

/** A column's default width and its limits, in px, as its tokens give them. */
interface LaneSizes {
  readonly defaultWidth: number;
  readonly limits: WidthLimits;
}

function laneSizesOf(lane: HTMLElement): LaneSizes {
  const px = (element: Element, token: `--lane-${string}`) =>
    Number.parseFloat(getComputedStyle(element).getPropertyValue(token));
  return {
    // A column the viewer resized has its own `--lane-width`; the board has the default.
    defaultWidth: px(lane.parentElement ?? lane, "--lane-width") || 0,
    limits: {
      min: px(lane, "--lane-min-width") || 0,
      max: px(lane, "--lane-max-width") || Number.POSITIVE_INFINITY,
    },
  };
}

function laneOf(resizer: HTMLElement): HTMLElement | null {
  return resizer.closest<HTMLElement>('[data-slot="lane"]');
}

/** A drag of a column's edge: where the pointer was when it began, and the column then. */
interface EdgeDrag {
  readonly pointerX: number;
  readonly width: number;
  readonly limits: WidthLimits;
}

/**
 * The strip in the gap after a column that resizes it: dragged, or focused and moved with the
 * arrow keys, Home and End. A double click gives the column its default width again.
 */
function LaneResizer({
  columnName,
  width,
  onDrag,
  onResize,
}: {
  columnName: string;
  /** The width the viewer gave the column, or undefined for the default. */
  width: number | undefined;
  /** Shows the width while the edge is dragged, or undefined when the drag is called off. */
  onDrag: (width: number | undefined) => void;
  /** Keeps a width, or undefined to go back to the default. */
  onResize: (width: number | undefined) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<LaneSizes | undefined>(undefined);
  const [drag, setDrag] = useState<EdgeDrag | undefined>(undefined);

  useLayoutEffect(() => {
    const lane = ref.current === null ? null : laneOf(ref.current);
    if (lane !== null) {
      setSizes(laneSizesOf(lane));
    }
  }, []);

  function startDrag(event: PointerEvent<HTMLDivElement>): void {
    const lane = laneOf(event.currentTarget);
    if (event.button !== 0 || lane === null) {
      return;
    }
    // Keeps the moves coming when the pointer gets ahead of the edge.
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      pointerX: event.clientX,
      width: lane.getBoundingClientRect().width,
      limits: laneSizesOf(lane).limits,
    });
  }

  function draggedTo(event: PointerEvent<HTMLDivElement>): number | undefined {
    return drag && clampWidth(drag.width + event.clientX - drag.pointerX, drag.limits);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>): void {
    const resized = draggedTo(event);
    setDrag(undefined);
    // A click without a move leaves the width as it was, default or not.
    if (resized !== undefined && event.clientX !== drag?.pointerX) {
      onResize(resized);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const lane = laneOf(event.currentTarget);
    if (lane === null) {
      return;
    }
    const { width: current } = lane.getBoundingClientRect();
    const resized = widthAfterKey(current, event.key, laneSizesOf(lane).limits);
    if (resized !== undefined) {
      event.preventDefault();
      onResize(resized);
    }
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> can't take the focus or the pointer.
    <div
      ref={ref}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Width of column ${columnName}`}
      aria-valuenow={sizes && clampWidth(width ?? sizes.defaultWidth, sizes.limits)}
      aria-valuemin={sizes?.limits.min}
      aria-valuemax={sizes?.limits.max}
      tabIndex={0}
      data-resizing={drag === undefined ? undefined : ""}
      className="lane-resizer"
      onPointerDown={startDrag}
      onPointerMove={(event) => {
        const dragged = draggedTo(event);
        if (dragged !== undefined) {
          onDrag(dragged);
        }
      }}
      onPointerUp={endDrag}
      onPointerCancel={() => {
        setDrag(undefined);
        onDrag(undefined);
      }}
      // A press inside selected text would drag the text and cancel the pointer.
      onDragStart={(event) => event.preventDefault()}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onResize(undefined)}
    />
  );
}

/**
 * A button at the foot of a lane that opens a field for new cards, one after another, each with
 * the tags `tagIds`. Each new card is pointed out as it shows, first under its stand-in id, then
 * under its own.
 */
function AddCard({
  column,
  tagIds,
  pointOutWhenShown,
}: {
  column: Column;
  tagIds: ReadonlySet<string>;
  pointOutWhenShown: (cardId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const createCard = useCreateCard(column.boardId);

  async function add(title: string): Promise<void> {
    pointOutWhenShown(pendingCardId(column.id));
    const card = await createCard.mutateAsync({
      columnId: column.id,
      title,
      ...(tagIds.size > 0 && { tagIds: [...tagIds] }),
    });
    pointOutWhenShown(card.id);
  }

  if (adding) {
    return (
      <NameForm
        label={`New card in ${column.name}`}
        hideLabel
        placeholder="Card title"
        maxLength={MAX_TITLE_LENGTH}
        submitLabel="Add"
        pendingLabel="Adding..."
        focusOnMount
        onSubmit={add}
        onCancel={() => setAdding(false)}
      />
    );
  }
  return (
    <Button
      ref={addButton}
      variant="ghost"
      size="sm"
      className="justify-start text-muted-foreground"
      onClick={() => setAdding(true)}
    >
      <PlusIcon data-icon="inline-start" aria-hidden />
      Add card
    </Button>
  );
}

/** A card in its lane. Memoized, as a drag renders every lane again each time it moves a card. */
const CardTileView = memo(function CardTileView({
  tile,
  index,
  columnId,
  accepts,
  holds,
  sorted,
}: {
  tile: CardTile;
  index: number;
  columnId: string;
  accepts: DropCheck;
  /** Whether the board has a card in its column, wherever a drag shows it. */
  holds: (cardId: string) => boolean;
  /**
   * Whether its column is sorted, so only the column's own cards go before or after it, which
   * rearranges the column: the column puts others in its order itself.
   */
  sorted: boolean;
}) {
  const { card } = tile;
  const { ref, handleRef, isDragging } = useSortable({
    id: card.id,
    index,
    group: columnId,
    type: CARD,
    collisionDetector: cardCollision,
    accept: (source) => {
      const cardId = String(source.id);
      return source.type === CARD && accepts(cardId) && (!sorted || holds(cardId));
    },
  });
  const edit = useEditCard(card);
  const searchMark = useSearchMark(card.id);

  // The list item is what dnd-kit lifts while dragging, as it is what React moves when the
  // order changes: dnd-kit only lifts it again when the lifted element itself moved.
  return (
    <li ref={ref}>
      <Card
        ref={handleRef}
        {...cardMark(card.id)}
        {...searchMark}
        size="sm"
        className={cn(
          "cursor-grab select-none",
          card.locked && "bg-lane text-muted-foreground",
          isDragging && "cursor-grabbing shadow-lg",
        )}
        onDoubleClick={edit}
      >
        <CardFace tile={tile} />
      </Card>
    </li>
  );
});

/** What a card shows. Memoized apart from its place, as its Markdown is slow to render. */
const CardFace = memo(function CardFace({
  tile: { card, waitingOn, blockers, levels, tags },
}: {
  tile: CardTile;
}) {
  const hasContent =
    card.description !== "" || waitingOn !== undefined || levels.length + tags.length > 0;

  return (
    <>
      <CardHeader>
        <CardTitle>{card.title}</CardTitle>
        <CardAction className="flex items-center gap-1">
          <CardNumber card={card} className="text-xs" />
          {blockers !== undefined && (
            <LockMark
              card={card}
              blockers={blockers}
              className={badgeVariants({ variant: "outline" })}
            />
          )}
          <EditCardButton card={card} />
        </CardAction>
      </CardHeader>
      {hasContent && (
        <CardContent className="flex flex-col gap-1">
          {card.description !== "" && (
            <Markdown
              preview
              text={card.description}
              className="line-clamp-2 text-muted-foreground"
            />
          )}
          {waitingOn !== undefined && <p className="text-xs">Waiting on {waitingOn}</p>}
          {levels.length + tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-1">
              <LevelChips levels={levels} />
              <TagChips tags={tags} />
            </div>
          )}
        </CardContent>
      )}
    </>
  );
});
