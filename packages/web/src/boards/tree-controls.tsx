import type { BoardDetail } from "@kanbranch/api-client";
import {
  ControlButton,
  Controls,
  type FitViewOptions,
  useReactFlow,
  useViewportStore,
} from "@xyflow/react";
import { MaximizeIcon, MinusIcon, NetworkIcon, PlusIcon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { motionAllowed } from "./show-card";
import { isArranged } from "./tree-spots";
import { usePlaceCards } from "./use-tree-spots";

/** How far the tree zooms out and in. */
export const ZOOM_LIMITS = { minZoom: 0.2, maxZoom: 2 };
/** How much a press of a zoom button zooms. */
const ZOOM_STEP = 1.2;
const ZOOM_DURATION_MS = 200;
const FIT_DURATION_MS = 300;

/**
 * The tree's buttons: zoom in and out, fit the view, and arrange the cards again once people have
 * moved some. React Flow's own zoom and fit without an animation; these glide, unless the viewer
 * asks for less motion.
 */
export function TreeControls({
  board,
  fitViewOptions,
}: {
  board: BoardDetail;
  fitViewOptions: FitViewOptions;
}) {
  const { fitView, getZoom, zoomTo } = useReactFlow();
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

  return (
    <Controls showZoom={false} showFitView={false} showInteractive={false}>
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
        title="Fit view"
        onClick={() => void fitView({ ...fitViewOptions, duration: durationOf(FIT_DURATION_MS) })}
      >
        <MaximizeIcon aria-hidden className="fill-none" />
      </ControlButton>
      {isArranged(board) && <ArrangeButton board={board} />}
    </Controls>
  );
}

function durationOf(milliseconds: number): number {
  return motionAllowed() ? milliseconds : 0;
}

/** Lets the tree lay itself out again, forgetting where people put its cards. */
function ArrangeButton({ board }: { board: BoardDetail }) {
  const placeCards = usePlaceCards(board.id);

  async function arrange(): Promise<void> {
    try {
      await placeCards.mutateAsync({
        action: "arranging the tree",
        spots: Object.fromEntries(
          board.cards.flatMap(({ id, treeSpot }) => (treeSpot === null ? [] : [[id, null]])),
        ),
      });
    } catch (error) {
      toast.error("Could not arrange the tree.", { description: errorMessage(error) });
    }
  }

  return (
    <ControlButton
      aria-label="Arrange cards automatically"
      title="Arrange cards automatically"
      disabled={placeCards.isPending}
      onClick={() => void arrange()}
    >
      <NetworkIcon aria-hidden className="fill-none" />
    </ControlButton>
  );
}
