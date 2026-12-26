import type { BoardDetail } from "@kanbranch/api-client";
import { type FitViewOptions, Panel, useReactFlow, useViewportStore } from "@xyflow/react";
import {
  ChevronDownIcon,
  HandIcon,
  type LucideIcon,
  MaximizeIcon,
  MinusIcon,
  MousePointer2Icon,
  NetworkIcon,
  PlusIcon,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { useReadCoveredEdges } from "@/components/content-area";
import { SWITCH_FRAME, SWITCH_OPTION } from "@/components/control-surface";
import { MenuChoices } from "@/components/list-controls";
import { SORT_ORDER_LABELS, SORT_ORDERS } from "@/components/list-order";
import { PAGE_BAR_BUTTON, PageBarDivider } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  ACTION_LABELS,
  type ShortcutAction,
  useKeyBindings,
  withKeys,
} from "@/settings/key-bindings";
import { useShortcut } from "@/settings/use-shortcut";
import { motionAllowed } from "./show-card";
import {
  ARRANGEMENT_LABELS,
  arrangementFromStorage,
  arrangementName,
  arrangementText,
  orderOf,
  TREE_ARRANGEMENTS,
  TREE_ORDER_KEYS,
  TREE_ORDER_LABELS,
  type TreeArrangement,
  withOrder,
} from "./tree-arrangement";
import type { TreeMode } from "./tree-mode";
import { wheelZoomFactor, zoomedAround } from "./tree-scroll";
import { isArranged } from "./tree-spots";
import { usePlaceCards } from "./use-tree-spots";

/** How far the tree zooms out and in. */
export const ZOOM_LIMITS = { minZoom: 0.2, maxZoom: 2 };
/** How much Zoom in and Zoom out zoom. */
const ZOOM_STEP = 1.2;
/** The zooms the menu offers by name. */
const ZOOM_LEVELS = [0.5, 1, 2];
const ZOOM_DURATION_MS = 200;
const FIT_DURATION_MS = 300;

const MODES = [
  { value: "select", action: "selectMode", icon: MousePointer2Icon },
  { value: "drag", action: "dragMode", icon: HandIcon },
] as const satisfies readonly {
  value: TreeMode;
  action: ShortcutAction;
  icon: LucideIcon;
}[];

/**
 * The tree's buttons, in a bar like the page's, and its shortcuts: its modes, for
 * selecting cards or for dragging the tree, a button that fits the view and a menu of zooms, and
 * the menu that arranges the cards. React Flow's own zoom and fit without an animation; these
 * glide, unless the viewer asks for less motion.
 */
export function TreeControls({
  board,
  fitViewOptions,
  mode,
  onModeChange,
  onRemoveLinks,
  arrangement,
  onArrangementChange,
}: {
  board: BoardDetail;
  fitViewOptions: FitViewOptions;
  mode: TreeMode;
  onModeChange: (mode: TreeMode) => void;
  /** Removes the selected links, which only has a key: each link has its own button. */
  onRemoveLinks: () => void;
  arrangement: TreeArrangement;
  onArrangementChange: (arrangement: TreeArrangement) => void;
}) {
  const buttons = useRef<HTMLDivElement>(null);
  const keys = useKeyBindings();
  const fit = useFitTree(fitViewOptions);

  /** Does what a key asks, unless it is held down or an open window covers the tree. */
  function onKey(event: KeyboardEvent, act: () => void): void {
    if (!event.repeat && buttons.current?.closest("[inert]") === null) {
      event.preventDefault();
      act();
    }
  }
  useShortcut("selectMode", (event) => onKey(event, () => onModeChange("select")));
  useShortcut("dragMode", (event) => onKey(event, () => onModeChange("drag")));
  useShortcut("fitTree", (event) => onKey(event, fit));
  useShortcut("removeLinks", (event) => onKey(event, onRemoveLinks));

  return (
    <Panel position="bottom-right">
      <div
        ref={buttons}
        role="toolbar"
        aria-label="Tree"
        className="glass-sidebar tree-bar flex items-center p-1"
      >
        <ModeSwitch mode={mode} onModeChange={onModeChange} />
        <PageBarDivider />
        <Button
          variant="ghost"
          aria-label="Fit view"
          title={withKeys("Fit view", keys.fitTree)}
          className={cn(PAGE_BAR_BUTTON, "size-8")}
          onClick={fit}
        >
          <MaximizeIcon aria-hidden />
        </Button>
        <ZoomMenu />
        <PageBarDivider />
        <ArrangeMenu
          board={board}
          arrangement={arrangement}
          onArrangementChange={onArrangementChange}
        />
      </div>
    </Panel>
  );
}

/** The tree's modes in one frame, as a board's views are in its page's bar, the current one filled. */
function ModeSwitch({
  mode,
  onModeChange,
}: {
  mode: TreeMode;
  onModeChange: (mode: TreeMode) => void;
}) {
  const keys = useKeyBindings();

  return (
    <fieldset aria-label="Mode" className={cn(SWITCH_FRAME, "mx-0.5")}>
      {MODES.map(({ value, action, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-label={ACTION_LABELS[action]}
          aria-pressed={mode === value}
          title={withKeys(ACTION_LABELS[action], keys[action])}
          className={SWITCH_OPTION}
          onClick={() => onModeChange(value)}
        >
          <Icon aria-hidden />
        </button>
      ))}
    </fieldset>
  );
}

/**
 * How far the tree is zoomed, over a menu that changes it, open while zooming step by step. The
 * wheel over it zooms too. All of them zoom around the middle of what the sidebar and the page's
 * bar leave of the tree.
 */
function ZoomMenu() {
  const { getViewport, getZoom, setViewport } = useReactFlow();
  const coveredEdges = useReadCoveredEdges();
  const trigger = useRef<HTMLButtonElement>(null);
  const percent = useViewportStore(({ transform }) => Math.round(transform[2] * 100));
  const isFarthest = useViewportStore(({ transform }) => transform[2] <= ZOOM_LIMITS.minZoom);
  const isClosest = useViewportStore(({ transform }) => transform[2] >= ZOOM_LIMITS.maxZoom);
  // Where the zoom in progress ends, so quick presses add up instead of starting from midway.
  const zoomingTo = useRef<number | undefined>(undefined);

  async function zoomTo(zoom: number, duration: number): Promise<void> {
    const view = trigger.current?.closest(".react-flow")?.getBoundingClientRect();
    if (view === undefined) {
      return;
    }
    const covered = coveredEdges();
    const middle = {
      x: (covered.left + view.right) / 2 - view.left,
      y: (covered.top + view.bottom) / 2 - view.top,
    };
    // React Flow's default glide swings around a middle that isn't the whole view's.
    await setViewport(zoomedAround(getViewport(), middle, zoom), {
      duration,
      interpolate: "linear",
    });
  }

  async function glideTo(zoom: number): Promise<void> {
    zoomingTo.current = zoom;
    await zoomTo(zoom, durationOf(ZOOM_DURATION_MS));
    if (zoomingTo.current === zoom) {
      zoomingTo.current = undefined;
    }
  }

  function zoomBy(factor: number): void {
    void glideTo(withinLimits((zoomingTo.current ?? getZoom()) * factor));
  }

  const onWheel = useEffectEvent((event: WheelEvent) => {
    // With Ctrl, the browser would zoom the page.
    event.preventDefault();
    zoomingTo.current = undefined;
    void zoomTo(withinLimits(getZoom() * wheelZoomFactor(event)), 0);
  });
  useEffect(() => {
    const button = trigger.current;
    const listener = (event: WheelEvent) => onWheel(event);
    // React's own wheel listeners are passive, and can't prevent anything.
    button?.addEventListener("wheel", listener, { passive: false });
    return () => button?.removeEventListener("wheel", listener);
  }, []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={trigger}
        aria-label={`Zoom: ${percent}%`}
        title="Zoom"
        render={<Button variant="ghost" className={cn(PAGE_BAR_BUTTON, "gap-1 pr-1.5 pl-2")} />}
      >
        {/* As wide as 100%, so the bar keeps its width while zooming. */}
        <span className="min-w-[4ch] text-right tabular-nums">{percent}%</span>
        <ChevronDownIcon aria-hidden className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" sideOffset={8} className="w-auto min-w-36">
        <DropdownMenuItem
          closeOnClick={false}
          disabled={isClosest}
          onClick={() => zoomBy(ZOOM_STEP)}
        >
          <PlusIcon aria-hidden />
          Zoom in
        </DropdownMenuItem>
        <DropdownMenuItem
          closeOnClick={false}
          disabled={isFarthest}
          onClick={() => zoomBy(1 / ZOOM_STEP)}
        >
          <MinusIcon aria-hidden />
          Zoom out
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {ZOOM_LEVELS.map((level) => (
          <DropdownMenuItem key={level} inset onClick={() => void glideTo(level)}>
            {level * 100}%
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function withinLimits(zoom: number): number {
  return Math.min(ZOOM_LIMITS.maxZoom, Math.max(ZOOM_LIMITS.minZoom, zoom));
}

function durationOf(milliseconds: number): number {
  return motionAllowed() ? milliseconds : 0;
}

/** Fits the whole tree into the view with `fitViewOptions`, gliding there. */
export function useFitTree(fitViewOptions: FitViewOptions): () => void {
  const { fitView } = useReactFlow();
  return useCallback(() => {
    void fitView({ ...fitViewOptions, duration: durationOf(FIT_DURATION_MS) });
  }, [fitView, fitViewOptions]);
}

/** Between the menu's columns, or on phones, where they are one under the other, between rows. */
const COLUMN_DIVIDER = "md:mx-1 md:-my-1 md:h-auto md:w-px";

/**
 * The menu that arranges the tree for the viewer, in three columns: as they put its cards, by its
 * links, or in lanes, then what orders the cards of each column of links, and which way. The
 * automatic arrangements, which show it pressed, share that order. While the arrangement is the
 * viewer's own, which has none, it can lay the tree out again, forgetting where they put its
 * cards.
 */
function ArrangeMenu({
  board,
  arrangement,
  onArrangementChange,
}: {
  board: BoardDetail;
  arrangement: TreeArrangement;
  onArrangementChange: (arrangement: TreeArrangement) => void;
}) {
  const placeCards = usePlaceCards(board.id);
  const order = orderOf(arrangement);
  const label = `Arrange cards: ${arrangementText(arrangement)}`;

  async function layOutAgain(): Promise<void> {
    try {
      await placeCards.mutateAsync({
        action: "laying out the tree again",
        spots: Object.fromEntries(
          board.cards.flatMap(({ id, treeSpot }) => (treeSpot === null ? [] : [[id, null]])),
        ),
      });
    } catch (error) {
      toast.error("Could not lay out the tree again.", { description: errorMessage(error) });
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        render={
          <Button
            variant="ghost"
            className={cn(
              PAGE_BAR_BUTTON,
              "size-8",
              arrangement.kind !== "custom" && "bg-active text-foreground",
            )}
          />
        }
      >
        <NetworkIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-auto min-w-44">
        <div className="flex max-md:flex-col">
          <MenuChoices
            title="Arrange by"
            options={TREE_ARRANGEMENTS.map(arrangementName)}
            labels={ARRANGEMENT_LABELS}
            value={arrangementName(arrangement)}
            onValueChange={(name) =>
              onArrangementChange(withOrder(arrangementFromStorage(name), order))
            }
          />
          <DropdownMenuSeparator className={COLUMN_DIVIDER} />
          <MenuChoices
            title="Order by"
            options={TREE_ORDER_KEYS}
            labels={TREE_ORDER_LABELS}
            value={order.key}
            onValueChange={(key) => onArrangementChange(withOrder(arrangement, { ...order, key }))}
            disabled={arrangement.kind === "custom"}
          />
          <DropdownMenuSeparator className={COLUMN_DIVIDER} />
          <MenuChoices
            title="Order"
            options={SORT_ORDERS}
            labels={SORT_ORDER_LABELS}
            value={order.order}
            onValueChange={(way) =>
              onArrangementChange(withOrder(arrangement, { ...order, order: way }))
            }
            disabled={order.key === "links"}
          />
        </div>
        {arrangement.kind === "custom" && isArranged(board) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={placeCards.isPending} onClick={() => void layOutAgain()}>
              Lay out again
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
