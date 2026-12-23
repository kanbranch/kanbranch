import type { BoardDetail, Dependency } from "@kanbranch/api-client";
import type { DependencyGraph } from "@kanbranch/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Background,
  BaseEdge,
  Controls,
  type EdgeProps,
  EdgeToolbar,
  type FitViewOptions,
  getSmoothStepPath,
  Handle,
  type HandleType,
  type NodeProps,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useConnection,
  useReactFlow,
} from "@xyflow/react";
import { XIcon } from "lucide-react";
import {
  memo,
  type RefObject,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { type CoveredEdges, useCoveredEdges } from "@/components/content-area";
import { ErrorMessage } from "@/components/error-message";
import { Button } from "@/components/ui/button";
import type { Rect } from "@/components/window-position";
import { cn } from "@/lib/utils";
import { TagChips } from "@/tags/tag-chips";
import type { TagFilter } from "@/tags/tags";
import { BOARD_VIEW_MARK, cardElementIn, cardMark } from "./blocker-lines";
import { titleOf } from "./board-lanes";
import { EditCardButton, ShowCardProvider, useCardActions } from "./card-actions";
import { isPendingCard } from "./card-edits";
import { CardNumber } from "./card-number";
import { CategoryDot } from "./category-dot";
import { graphOf, judgeLink, linkErrorMessage } from "./dependency-edits";
import { midpointOf, roundedPath } from "./edge-path";
import { LevelChips } from "./level-chips";
import { LockMark } from "./lock-mark";
import { useRevealMatch, useSearchMark, useShownOrder } from "./search-marks";
import { clearSpot, motionAllowed, outlineCard, pointOutCard } from "./show-card";
import { TreeAddCard } from "./tree-add-card";
import {
  type CardNode,
  type DependencyEdge,
  type DependencyEdgeData,
  type DragHint,
  dependencyOf,
  dragHint,
  readingOrder,
  treeEdges,
  treeNodes,
  withSelections,
} from "./tree-elements";
import { CARD_NODE_SIZE, layoutTree, type Point, type TreeLayout, treeShape } from "./tree-layout";
import { useAddDependency, useRemoveDependency } from "./use-dependency-edits";
import { useRevealOpenedCard } from "./use-reveal-opened-card";

const NODE_TYPES = { card: CardNodeView };
const EDGE_TYPES = { dependency: DependencyEdgeView };
const DELETE_KEYS = ["Backspace", "Delete"];
/** The mouse buttons that pan the tree: the left one, and the right one, as on the kanban. */
const PAN_BUTTONS = [0, 2];
/** How long the tree takes to pan to a card. */
const PAN_DURATION_MS = 300;
/** How far fitting the view keeps the cards from the edges of what the bars leave. */
const FIT_MARGIN_PX = 32;
const HANDLE_CLASS = "size-3 border-2 border-muted-foreground bg-background";
const HELP =
  "Drag from a card's right edge to the card that should require it. Select a link and press Delete to remove it.";

/**
 * The board as a dependency tree, each card left of the cards that require it.
 *
 * Dragging from one card to another adds a dependency; selecting a link and pressing Delete,
 * or its Remove button, drops it. A link that would close a loop is refused while dragging,
 * with the check the API runs. New cards are added from a panel in the corner, and a double
 * click on a card edits it, so it doesn't zoom. While the page searches, the cards it doesn't
 * find fade, and the tree pans to the match it is on, which is outlined. Cards `tagFilter`
 * doesn't show fade too, and new cards get the tags it keeps.
 *
 * It spans the screen behind the sidebar and the page's bar, so cards pass under their glass,
 * while its panels, fitting the view and panning to a card keep to the part they leave.
 */
export function TreeView({ board, tagFilter }: { board: BoardDetail; tagFilter: TagFilter }) {
  const layout = useTreeLayout(board);
  const view = useRef<HTMLDivElement>(null);
  const covered = useCoveredEdges();
  const coveredTokens: Readonly<Record<`--tree-covered-${string}`, string>> = {
    "--tree-covered-left": `${covered.left}px`,
    "--tree-covered-top": `${covered.top}px`,
  };
  // While the sidebar animates its width, the edges change on every frame: its panels follow them
  // through the tokens, and the tree itself, which takes longer to render, once they settle.
  const settledCovered = useDeferredValue(covered);

  if (layout.isPending) {
    return <p className="p-6 text-muted-foreground">Laying out the tree...</p>;
  }
  if (layout.isError) {
    return <ErrorMessage title="Could not lay out the tree." error={layout.error} />;
  }
  return (
    <div
      ref={view}
      {...BOARD_VIEW_MARK}
      className="tree-view fixed inset-0"
      style={{ ...coveredTokens }}
    >
      <ReactFlowProvider>
        <DependencyTree
          board={board}
          layout={layout.data}
          view={view}
          covered={settledCovered}
          newCardTags={tagFilter.kept}
        />
      </ReactFlowProvider>
    </div>
  );
}

/**
 * The board's layout, computed once per tree shape. Through the query cache, the last layout
 * stays on screen while a changed shape is laid out.
 */
function useTreeLayout(board: BoardDetail) {
  const shape = treeShape(board);
  return useQuery({
    queryKey: ["tree-layout", shape],
    queryFn: () => layoutTree(shape),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

const DependencyTree = memo(function DependencyTree({
  board,
  layout,
  view,
  covered,
  newCardTags,
}: {
  board: BoardDetail;
  layout: TreeLayout;
  view: RefObject<HTMLElement | null>;
  covered: CoveredEdges;
  newCardTags: ReadonlySet<string>;
}) {
  const { editCard } = useCardActions();
  const centerOn = useCenterOnCard(view, covered);
  const fitViewOptions = useMemo(() => fitViewOptionsFor(covered), [covered]);
  const showCard = useCallback(
    (cardId: string) => {
      const card = centerOn(cardId);
      if (card !== undefined) {
        pointOutCard(card, card.closest<HTMLElement>(".react-flow__node") ?? card);
      }
    },
    [centerOn],
  );
  const showNewCard = useCallback(
    (cardId: string) => {
      const card = centerOn(cardId);
      if (card !== undefined) {
        outlineCard(card);
      }
    },
    [centerOn],
  );
  const revealCard = useCallback(
    (cardId: string, windowRect: Rect | undefined) => {
      const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
      if (view.current === null || card === undefined) {
        return;
      }
      const box = view.current.getBoundingClientRect();
      const area = {
        x: covered.left,
        y: covered.top,
        width: box.right - covered.left,
        height: box.bottom - covered.top,
      };
      const spot = clearSpot(area, windowRect, card.getBoundingClientRect());
      if (spot !== undefined) {
        centerOn(cardId, spot);
      }
      outlineCard(card);
    },
    [centerOn, view, covered],
  );
  useRevealMatch(centerOn);
  useRevealOpenedCard(board.id, revealCard);
  const addDependency = useAddDependency(board.id);
  const removeDependency = useRemoveDependency(board.id);
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<ReadonlySet<string>>(() => new Set());
  const graph = useMemo(() => graphOf(board), [board]);
  const nodes = useMemo(() => treeNodes(board, layout), [board, layout]);
  useShownOrder(useMemo(() => readingOrder(nodes), [nodes]));
  const edges = useMemo(
    () => treeEdges(board, layout, selectedEdgeIds),
    [board, layout, selectedEdgeIds],
  );

  async function link(dependency: Dependency): Promise<void> {
    try {
      await addDependency.mutateAsync(dependency);
    } catch (error) {
      toast.error(
        `Could not make "${titleOf(board, dependency.dependentId)}" require "${titleOf(board, dependency.prerequisiteId)}".`,
        { description: linkErrorMessage(board, error) },
      );
    }
  }

  async function unlink(dependency: Dependency): Promise<void> {
    try {
      await removeDependency.mutateAsync(dependency);
    } catch (error) {
      toast.error(
        `"${titleOf(board, dependency.dependentId)}" still requires "${titleOf(board, dependency.prerequisiteId)}".`,
        { description: errorMessage(error) },
      );
    }
  }

  return (
    <ShowCardProvider showCard={showCard}>
      <ReactFlow<CardNode, DependencyEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onEdgesChange={(changes) => {
          const selections = changes.getByType("select");
          if (selections.length > 0) {
            setSelectedEdgeIds((current) => withSelections(current, selections));
          }
        }}
        isValidConnection={(connection) =>
          judgeLink(graph, dependencyOf(connection)).kind === "allowed"
        }
        onConnect={(connection) => void link(dependencyOf(connection))}
        onConnectEnd={(_event, connection) => {
          if (connection.isValid === false) {
            const hint = hintOf(board, graph, connection);
            if (hint.refused) {
              toast.error(hint.text);
            }
          }
        }}
        onDelete={({ edges: removed }) => {
          for (const edge of removed) {
            void unlink(dependencyOf(edge));
          }
        }}
        deleteKeyCode={DELETE_KEYS}
        nodesDraggable={false}
        panOnDrag={PAN_BUTTONS}
        zoomOnDoubleClick={false}
        onNodeDoubleClick={(_event, { id }) => {
          if (!isPendingCard(id)) {
            editCard(id);
          }
        }}
        fitView
        fitViewOptions={fitViewOptions}
        minZoom={0.2}
      >
        <Background />
        <Controls showInteractive={false} fitViewOptions={fitViewOptions} />
        <TreeAddCard board={board} tagIds={newCardTags} showNewCard={showNewCard} />
        <TreeHint board={board} graph={graph} />
      </ReactFlow>
    </ShowCardProvider>
  );
});

/**
 * Fits the tree into what the sidebar and the bar leave of the screen, never zooming past full
 * size, so a lone card doesn't fill it.
 */
function fitViewOptionsFor(covered: CoveredEdges): FitViewOptions {
  return {
    maxZoom: 1,
    padding: {
      top: `${covered.top + FIT_MARGIN_PX}px`,
      left: `${covered.left + FIT_MARGIN_PX}px`,
      right: `${FIT_MARGIN_PX}px`,
      bottom: `${FIT_MARGIN_PX}px`,
    },
  };
}

/**
 * Pans the tree in `view` to a laid out card, keeping the zoom: its middle goes to `at`, a spot on
 * the screen, by default the middle of the part of the view the sidebar and the bar leave
 * (`covered`). Returns the card's element, or undefined when the tree doesn't show the card (yet).
 */
function useCenterOnCard(
  view: RefObject<HTMLElement | null>,
  covered: CoveredEdges,
): (cardId: string, at?: Point) => HTMLElement | undefined {
  const { getInternalNode, getZoom, setCenter } = useReactFlow();
  return useCallback(
    (cardId: string, at?: Point) => {
      const node = getInternalNode(cardId);
      const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
      if (view.current === null || node === undefined || card === undefined) {
        return undefined;
      }
      const box = view.current.getBoundingClientRect();
      const spot = at ?? { x: (covered.left + box.right) / 2, y: (covered.top + box.bottom) / 2 };
      const { x, y } = node.internals.positionAbsolute;
      const zoom = getZoom();
      // React Flow centers on the middle of the whole view.
      void setCenter(
        x + CARD_NODE_SIZE.width / 2 + (box.x + box.width / 2 - spot.x) / zoom,
        y + CARD_NODE_SIZE.height / 2 + (box.y + box.height / 2 - spot.y) / zoom,
        { zoom, duration: motionAllowed() ? PAN_DURATION_MS : 0 },
      );
      return card;
    },
    [getInternalNode, getZoom, setCenter, view, covered],
  );
}

/** The part of React Flow's connection state, during or after a drag, that a hint needs. */
interface ConnectionDrag {
  readonly fromNode: { readonly id: string };
  readonly fromHandle: { readonly type: HandleType };
  readonly toNode: { readonly id: string } | null;
  readonly toHandle: { readonly type: HandleType } | null;
}

function hintOf(board: BoardDetail, graph: DependencyGraph, drag: ConnectionDrag): DragHint {
  const to =
    drag.toNode === null || drag.toHandle === null
      ? undefined
      : { cardId: drag.toNode.id, handle: drag.toHandle.type };
  return dragHint(board, graph, { cardId: drag.fromNode.id, handle: drag.fromHandle.type }, to);
}

/** How to edit links, or while a link is dragged, what dropping it would do. */
function TreeHint({ board, graph }: { board: BoardDetail; graph: DependencyGraph }) {
  const connection = useConnection();
  const hint = connection.inProgress
    ? hintOf(board, graph, connection)
    : { text: HELP, refused: false };

  return (
    <Panel
      position="top-center"
      role="status"
      className={cn(
        "max-w-md rounded-md border bg-background/90 px-3 py-1.5 text-center text-sm shadow-xs",
        hint.refused ? "border-destructive text-destructive" : "text-muted-foreground",
      )}
    >
      {hint.text}
    </Panel>
  );
}

function CardNodeView({ data: { card, column, blockers, levels, tags } }: NodeProps<CardNode>) {
  const searchMark = useSearchMark(card.id);
  return (
    <div
      {...cardMark(card.id)}
      {...searchMark}
      className={cn(
        // React Flow turns pointer events off on nodes that can't be selected or dragged.
        "pointer-events-auto flex size-full flex-col justify-between gap-1 rounded-lg border px-3 py-2 shadow-xs",
        column.category === "done"
          ? "border-emerald-500/60"
          : "border-border dark:border-muted-foreground/40",
        card.locked ? "border-dashed bg-muted text-muted-foreground dark:bg-background" : "bg-card",
      )}
    >
      <Handle type="target" position={Position.Left} className={HANDLE_CLASS} />
      <div className="flex items-start gap-1">
        <p className="line-clamp-2 flex-1 font-medium text-sm leading-snug">{card.title}</p>
        <div className="nodrag nopan -mt-0.5 -mr-1.5 flex">
          <EditCardButton card={card} />
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
        <CardNumber card={card} />
        <CategoryDot category={column.category} />
        <span className="truncate">{column.name}</span>
        <LevelChips levels={levels} compact className="shrink-0 flex-nowrap" />
        <TagChips tags={tags} variant="dots" className="shrink-0" />
        {blockers !== undefined && (
          <LockMark
            card={card}
            blockers={blockers}
            className="nodrag nopan ml-auto flex items-center gap-1 rounded-sm"
          />
        )}
      </div>
      <Handle type="source" position={Position.Right} className={HANDLE_CLASS} />
    </div>
  );
}

function DependencyEdgeView({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  selected,
  data,
}: EdgeProps<DependencyEdge>) {
  const { deleteElements } = useReactFlow();
  const route = data?.route;
  const [path, labelX, labelY] =
    route === undefined
      ? // A link added since the layout, until the next one routes it.
        getSmoothStepPath({
          sourceX,
          sourceY,
          sourcePosition,
          targetX,
          targetY,
          targetPosition,
          borderRadius: EDGE_CORNER_RADIUS,
        })
      : routedPath(route);

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={cn(
          edgeStroke(selected === true, data),
          data?.gating === false && "[stroke-dasharray:4_4]",
        )}
      />
      <EdgeToolbar edgeId={id} x={labelX} y={labelY}>
        <Button
          size="xs"
          variant="outline"
          onClick={() => void deleteElements({ edges: [{ id }] })}
        >
          <XIcon data-icon="inline-start" aria-hidden />
          Remove
        </Button>
      </EdgeToolbar>
    </>
  );
}

const EDGE_CORNER_RADIUS = 8;

/** A routed link's path, with the middle where its toolbar goes, as React Flow's path helpers. */
function routedPath(route: readonly Point[]): [path: string, labelX: number, labelY: number] {
  const middle = midpointOf(route);
  return [roundedPath(route, EDGE_CORNER_RADIUS), middle.x, middle.y];
}

/** Done prerequisites draw green; a selected link stands out over both. */
function edgeStroke(selected: boolean, data: DependencyEdgeData | undefined): string {
  if (selected) {
    return "stroke-primary stroke-2";
  }
  if (data?.met) {
    return "stroke-emerald-500 stroke-[1.5]";
  }
  return "stroke-muted-foreground/60 stroke-[1.5]";
}
