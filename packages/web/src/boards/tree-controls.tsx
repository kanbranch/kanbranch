import type { BoardDetail } from "@kanbranch/api-client";
import {
  ControlButton,
  type FitViewOptions,
  Panel,
  useReactFlow,
  useViewportStore,
} from "@xyflow/react";
import {
  HandIcon,
  MaximizeIcon,
  MinusIcon,
  MousePointer2Icon,
  NetworkIcon,
  PlusIcon,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { SortChoices } from "@/components/list-controls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { motionAllowed } from "./show-card";
import {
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
import { isArranged } from "./tree-spots";
import { keepsKeysToItself } from "./use-board-undo";
import { usePlaceCards } from "./use-tree-spots";

/** How far the tree zooms out and in. */
export const ZOOM_LIMITS = { minZoom: 0.2, maxZoom: 2 };
/** How much a press of a zoom button zooms. */
const ZOOM_STEP = 1.2;
const ZOOM_DURATION_MS = 200;
const FIT_DURATION_MS = 300;

/** The menus and lists whose items typing a letter looks for, and pop-ups over the tree. */
const TAKES_LETTERS = '[role="menu"], [role="listbox"], [role="dialog"]';

/**
 * The tree's buttons: what the left mouse button does (S selects, D drags the tree), and below,
 * zoom in and out, fit the view (F), and the menu that arranges the cards. React Flow's own zoom
 * and fit without an animation; these glide, unless the viewer asks for less motion.
 */
export function TreeControls({
  board,
  fitViewOptions,
  mode,
  onModeChange,
  arrangement,
  onArrangementChange,
}: {
  board: BoardDetail;
  fitViewOptions: FitViewOptions;
  mode: TreeMode;
  onModeChange: (mode: TreeMode) => void;
  arrangement: TreeArrangement;
  onArrangementChange: (arrangement: TreeArrangement) => void;
}) {
  const buttons = useRef<HTMLDivElement>(null);
  const { getZoom, zoomTo } = useReactFlow();
  const fit = useFitTree(fitViewOptions);
  const isFarthest = useViewportStore(({ transform }) => transform[2] <= ZOOM_LIMITS.minZoom);
  const isClosest = useViewportStore(({ transform }) => transform[2] >= ZOOM_LIMITS.maxZoom);
  // Where the zoom in progress ends, so quick presses add up instead of starting from midway.
  const zoomingTo = useRef<number | undefined>(undefined);

  async function zoomBy(factor: number): Promise<void> {
    const { minZoom, maxZoom } = ZOOM_LIMITS;
    const zoom = Math.min(maxZoom, Math.max(minZoom, (zoomingTo.current ?? getZoom()) * factor));
    zoomingTo.current = zoom;
    await zoomTo(zoom, { duration: durationOf(ZOOM_DURATION_MS) });
    if (zoomingTo.current === zoom) {
      zoomingTo.current = undefined;
    }
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.repeat ||
      keepsKeysToItself(event.target) ||
      (event.target instanceof Element && event.target.closest(TAKES_LETTERS) !== null) ||
      // An open window covers the tree.
      buttons.current?.closest("[inert]") !== null
    ) {
      return;
    }
    switch (event.key.toLowerCase()) {
      case "s":
        return onModeChange("select");
      case "d":
        return onModeChange("drag");
      case "f":
        return fit();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <Panel ref={buttons} position="bottom-left" className="flex flex-col gap-2">
      <fieldset aria-label="Left mouse button" className="react-flow__controls">
        <ModeButton
          label="Select mode"
          shortcut="S"
          pressed={mode === "select"}
          onPress={() => onModeChange("select")}
        >
          <MousePointer2Icon aria-hidden className="fill-none" />
        </ModeButton>
        <ModeButton
          label="Drag mode"
          shortcut="D"
          pressed={mode === "drag"}
          onPress={() => onModeChange("drag")}
        >
          <HandIcon aria-hidden className="fill-none" />
        </ModeButton>
      </fieldset>
      <fieldset aria-label="View" className="react-flow__controls">
        <ControlButton
          aria-label="Zoom in"
          title="Zoom in"
          disabled={isClosest}
          onClick={() => void zoomBy(ZOOM_STEP)}
        >
          <PlusIcon aria-hidden className="fill-none" />
        </ControlButton>
        <ControlButton
          aria-label="Zoom out"
          title="Zoom out"
          disabled={isFarthest}
          onClick={() => void zoomBy(1 / ZOOM_STEP)}
        >
          <MinusIcon aria-hidden className="fill-none" />
        </ControlButton>
        <ControlButton
          aria-label="Fit view"
          title="Fit view (F)"
          aria-keyshortcuts="F"
          onClick={fit}
        >
          <MaximizeIcon aria-hidden className="fill-none" />
        </ControlButton>
        <ArrangeMenu
          board={board}
          arrangement={arrangement}
          onArrangementChange={onArrangementChange}
        />
      </fieldset>
    </Panel>
  );
}

/** One of the modes, shown pressed down while it is the current one. */
function ModeButton({
  label,
  shortcut,
  pressed,
  onPress,
  children,
}: {
  label: string;
  shortcut: string;
  pressed: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <ControlButton
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcut}
      title={`${label} (${shortcut})`}
      className={cn(pressed && "bg-active inset-shadow-pressed")}
      onClick={onPress}
    >
      {children}
    </ControlButton>
  );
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

/**
 * The menu that arranges the tree for the viewer: as they put its cards, by its links, or in lanes.
 * Shown pressed while the arrangement is automatic, when it also orders the cards of each column
 * of links, an order the other automatic arrangements keep. While the arrangement is the
 * viewer's own, it lays the tree out again instead, forgetting where they put its cards.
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
          <ControlButton
            className={cn(arrangement.kind !== "custom" && "bg-active inset-shadow-pressed")}
          />
        }
      >
        <NetworkIcon aria-hidden className="fill-none" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-auto min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Arrange cards</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={arrangementName(arrangement)}
            onValueChange={(name: string) =>
              onArrangementChange(withOrder(arrangementFromStorage(name), orderOf(arrangement)))
            }
          >
            {TREE_ARRANGEMENTS.map((choice) => (
              <DropdownMenuRadioItem key={arrangementName(choice)} value={arrangementName(choice)}>
                {arrangementText(choice)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        {arrangement.kind !== "custom" && (
          <>
            <DropdownMenuSeparator />
            <SortChoices
              keys={TREE_ORDER_KEYS}
              labels={TREE_ORDER_LABELS}
              sort={arrangement.order}
              onSortChange={(order) => onArrangementChange(withOrder(arrangement, order))}
              title="Order cards by"
              unordered="links"
            />
          </>
        )}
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
