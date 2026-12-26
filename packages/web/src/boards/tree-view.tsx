import type { BoardDetail, Card, Dependency, SavedTree, TreeGroup } from "@kanbranch/api-client";
import type { DependencyGraph } from "@kanbranch/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Background,
  BaseEdge,
  type EdgeProps,
  EdgeToolbar,
  type FitViewOptions,
  Handle,
  type HandleType,
  type NodeProps,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useConnection,
  useNodesData,
  useReactFlow,
  useViewportStore,
  ViewportPortal,
} from "@xyflow/react";
import { ArrowRightIcon, XIcon } from "lucide-react";
import {
  memo,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmDialog } from "@/components/confirm-button";
import { type CoveredEdges, useCoveredEdges } from "@/components/content-area";
import { ErrorMessage } from "@/components/error-message";
import { menuOnLongPress } from "@/components/long-press";
import { NameDialog } from "@/components/name-dialog";
import { Button } from "@/components/ui/button";
import { withoutMenuAfterDrag } from "@/components/use-drag-pan";
import { useNarrowScreen } from "@/components/use-narrow-screen";
import type { Rect } from "@/components/window-position";
import { cn } from "@/lib/utils";
import { usePreferencesLoaded } from "@/preferences/use-preference";
import { useTreeWheel } from "@/settings/tree-wheel";
import { TagChips } from "@/tags/tag-chips";
import type { TagFilter } from "@/tags/tags";
import { BOARD_VIEW_MARK, cardElementIn, cardMark } from "./blocker-lines";
import { BlockerLinksProvider, useIsBlockingLink } from "./blocker-links";
import { titleOf } from "./board-lanes";
import { arrangingTreeStep } from "./board-undo";
import { EditCardButton, ShowCardProvider, useCardActions, useShowCard } from "./card-actions";
import { isPendingCard } from "./card-edits";
import { CardNumber } from "./card-number";
import { CategoryDot } from "./category-dot";
import { graphOf, judgeLink, linkErrorMessage } from "./dependency-edits";
import { midpointOf, pathLength, roundedPath, spotAlong, stepRoute } from "./edge-path";
import { cardsIn, type HiddenColumns, leftOutColumns } from "./hidden-columns";
import { LevelChips } from "./level-chips";
import { LockMark } from "./lock-mark";
import { useRevealMatch, useSearchMark, useShownOrder } from "./search-marks";
import { motionAllowed, outlineCard, pointOutCard, revealSpot, revealZoom } from "./show-card";
import { TreeAddCard } from "./tree-add-card";
import { sameArrangement, storedArrangement, type TreeArrangement } from "./tree-arrangement";
import { TreeContextMenu, useTreeContextMenu } from "./tree-context-menu";
import { TreeControls, useFitTree, ZOOM_LIMITS } from "./tree-controls";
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
  withNodesMoved,
  withRoutesDropped,
} from "./tree-elements";
import { TreeGroupBoxes } from "./tree-group-boxes";
import {
  groupsFromLanes,
  MAX_GROUP_NAME_LENGTH,
  MAX_TREE_GROUPS,
  NEW_GROUP_SIZE,
  reachPast,
  rectAround,
  withGroupAdded,
} from "./tree-groups";
import { TreeHelp } from "./tree-help";
import {
  leftButtonPans,
  markPanning,
  modeProps,
  type PanButtons,
  type TreeMode,
  usePanButtons,
  useTreeMode,
} from "./tree-mode";
import { treeLayoutQuery } from "./tree-queries";
import { useTreeWheelTurns } from "./tree-scroll";
import { withNodesSelected } from "./tree-selection";
import { CARD_NODE_SIZE, type Point, type TreeLayout } from "./tree-shape";
import { TREE_GRID } from "./tree-spots";
import { useUndoHistory } from "./undo-history";
import { useCardMoves } from "./use-card-moves";
import { useAddDependency, useRemoveDependency } from "./use-dependency-edits";
import { useGroupMoves } from "./use-group-moves";
import { useOwnTree } from "./use-own-tree";
import { useRevealOpenedCard } from "./use-reveal-opened-card";
import { useSavedTrees } from "./use-saved-trees";
import { useTreeArrangement } from "./use-tree-arrangement";
import { useTreeEdits } from "./use-tree-edits";
import { useTreeSelection } from "./use-tree-selection";
import { useBoardViewMemory } from "./view-memory";

const NO_GROUPS: readonly TreeGroup[] = [];
const NODE_TYPES = { card: CardNodeView };
const PRO_OPTIONS = { hideAttribution: true };
const EDGE_TYPES = { dependency: DependencyEdgeView };
/** Cards move from one dot of the background to the next. */
const SNAP_GRID: [number, number] = [TREE_GRID, TREE_GRID];
/**
 * What React Flow doesn't pan from, as the end of a class selector: the handles and buttons marked
 * `nopan`, but not cards, which it marks too when they can be dragged, so the right button pans
 * from them.
 */
const NO_PAN_CLASS = "nopan:not(.react-flow__node)";
const CARD_KEYS =
  "Press Enter or Space to select the card, the arrow keys to move the selected cards, and Escape to unselect it.";
const ARIA_LABELS = {
  "node.a11yDescription.default": CARD_KEYS,
  "node.a11yDescription.keyboardDisabled": CARD_KEYS,
};
/** How long the tree takes to pan to a card. */
const PAN_DURATION_MS = 300;
/** How far fitting the view keeps the cards from the edges of what the bars leave. */
const FIT_MARGIN_PX = 32;
const HANDLE_CLASS = "nopan size-3 border-2 border-muted-foreground bg-background";

/**
 * The board as a dependency tree, each card left of the cards that require it.
 *
 * Dragging from one card to another adds a dependency; selecting a link and pressing Delete,
 * or its Remove button, drops it. The viewer arranges the cards from a menu by the zoom buttons:
 * as they put them, by links, or in lanes by column or category, which their account keeps per
 * board. Dragging a card moves it, from one dot of the grid to the next, with the others
 * selected, and from then on every card keeps its place, the viewer's own, until they pick an
 * automatic arrangement; in one of those, the cards keep the places it gave them, its lanes become
 * groups, and the tree becomes the viewer's own. Groups are named boxes around cards, which move
 * with them, and the viewer's own can be saved under a name. Another arrangement fits the view to the tree once laid out. Changing links keeps the
 * cards where they are too, in the viewer's own arrangement. A link that would close a loop is
 * refused while dragging, with the check the API runs. New cards are added from a panel in the
 * corner, and a double click on a card edits it, so it doesn't zoom. While the page searches, the
 * cards it doesn't find fade, and the tree pans to the match it is on, which is outlined. Cards
 * `tagFilter` doesn't show fade too, and new cards get the tags it keeps.
 *
 * The cards of the columns the viewer hides (`hidden`) fade too, or the tree leaves them out, as
 * they choose. Left out, they make no room in an automatic arrangement; in custom they keep their
 * places, which show as outlines while cards move, and cards dropped there move off them.
 *
 * Cards are selected as files are in a file explorer: by clicks, with Ctrl and Shift, and by
 * drawing a box from the background. The arrow keys move them too. A right click, or a long press by touch, opens a menu that
 * adds groups, empty or around them. What drags the tree, what the
 * wheel does and the keys are the viewer's choice (`ShortcutsSettings`), in each mode; in drag
 * mode, cards only open.
 *
 * It spans the screen behind the sidebar and the page's bar, so cards pass under their glass,
 * while its panels, fitting the view and panning to a card keep to the part they leave.
 */
export function TreeView({
  board,
  tagFilter,
  hidden,
}: {
  board: BoardDetail;
  tagFilter: TagFilter;
  hidden: HiddenColumns;
}) {
  const [arrangement, setArrangement] = useTreeArrangement(board.id);
  // Laid out as the viewer arranges it, so the tree doesn't move once their preferences come.
  const arranged = usePreferencesLoaded();
  const leftOut = useMemo(() => leftOutColumns(hidden), [hidden]);
  const layout = useTreeLayout(board, arrangement, leftOut, arranged);
  const view = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useTreeMode();
  const panButtons = usePanButtons(mode);
  // While the sidebar animates its width, the edges change on every frame: its panels follow them
  // through `--content-covered-*`, and the tree itself, slower to render, once they settle.
  const covered = useDeferredValue(useCoveredEdges());

  if (!arranged || layout.isPending) {
    return <p className="p-6 text-muted-foreground">Laying out the tree...</p>;
  }
  if (layout.isError) {
    return <ErrorMessage title="Could not lay out the tree." error={layout.error} />;
  }
  return (
    <div
      ref={view}
      {...BOARD_VIEW_MARK}
      className="tree-view fixed inset-x-0 top-0 bottom-(--foot-bar-height)"
      data-left-pans={leftButtonPans(panButtons) ? "" : undefined}
      onPointerDownCapture={(event) => {
        withoutMenuAfterDrag(event);
        menuOnLongPress(event);
        markPanning(event, panButtons, NO_PAN_CLASS);
      }}
    >
      <ReactFlowProvider>
        <DependencyTree
          board={board}
          layout={layout.data}
          laidOut={!layout.isPlaceholderData}
          view={view}
          covered={covered}
          newCardTags={tagFilter.kept}
          hidden={hidden}
          leftOut={leftOut}
          mode={mode}
          panButtons={panButtons}
          onModeChange={setMode}
          arrangement={arrangement}
          onArrangementChange={setArrangement}
        />
      </ReactFlowProvider>
    </div>
  );
}

function useTreeLayout(
  board: BoardDetail,
  arrangement: TreeArrangement,
  leftOut: ReadonlySet<string>,
  enabled: boolean,
) {
  const shown = useRef<TreeLayout>(undefined);
  const layout = useQuery({
    ...treeLayoutQuery(board, arrangement, leftOut, () => shown.current),
    enabled,
    placeholderData: keepPreviousData,
  });
  useEffect(() => {
    shown.current = layout.data;
  }, [layout.data]);
  return layout;
}

const DependencyTree = memo(function DependencyTree({
  board,
  layout,
  laidOut,
  view,
  covered,
  newCardTags,
  hidden,
  leftOut,
  mode,
  panButtons,
  onModeChange,
  arrangement,
  onArrangementChange,
}: {
  board: BoardDetail;
  layout: TreeLayout;
  /** Whether `layout` is the board's as arranged now, not the one before while ELK works. */
  laidOut: boolean;
  view: RefObject<HTMLElement | null>;
  covered: CoveredEdges;
  newCardTags: ReadonlySet<string>;
  hidden: HiddenColumns;
  /** The columns whose cards `layout` leaves out. */
  leftOut: ReadonlySet<string>;
  mode: TreeMode;
  panButtons: PanButtons;
  onModeChange: (mode: TreeMode) => void;
  arrangement: TreeArrangement;
  onArrangementChange: (arrangement: TreeArrangement) => void;
}) {
  const { editCard } = useCardActions();
  const undoHistory = useUndoHistory();
  const [ownTree, setOwnTree] = useOwnTree(board.id);
  const savedTrees = useSavedTrees(board.id);
  // The question asked before a saved arrangement replaces the viewer's own, and how it is
  // answered.
  const [replacing, setReplacing] = useState<{
    open: boolean;
    opening: SavedTree;
    answer: (replace: boolean) => void;
  }>();
  useTreeWheelTurns(view, useTreeWheel(mode), ZOOM_LIMITS);
  const centerOn = useCenterOnCard(view, covered);
  const { getViewport, getZoom, deleteElements, screenToFlowPosition } = useReactFlow();
  const memory = useBoardViewMemory();
  // Panned and zoomed as the viewer left it, e.g. before switching to the kanban and back.
  const [leftAt] = useState(() => memory?.treeOf(board.id));
  useEffect(
    () => () => memory?.rememberTree(board.id, getViewport()),
    [memory, board.id, getViewport],
  );
  const isCustom = arrangement.kind === "custom";
  // Lanes are groups too, which the first change by hand makes the viewer's own.
  const shownGroups = useMemo(() => {
    if (arrangement.kind === "lanes") {
      return groupsFromLanes(board, arrangement.by, layout.lanes ?? []);
    }
    return arrangement.kind === "custom" ? ownTree.groups : NO_GROUPS;
  }, [arrangement, board, layout.lanes, ownTree.groups]);
  const fitViewOptions = useMemo(
    () => fitViewOptionsFor(covered, reachPast(Object.values(layout.cards), shownGroups)),
    [covered, layout.cards, shownGroups],
  );
  const fit = useFitTree(fitViewOptions);
  // What the view was fitted to: another arrangement, a saved one included, fits it again once laid
  // out, unless a change by hand brought it, which would pull the tree away from under the pointer.
  const shown = shownAs(arrangement, ownTree.savedId);
  const fittedTo = useRef(shown);
  useEffect(() => {
    if (laidOut && fittedTo.current !== shown) {
      fittedTo.current = shown;
      fit();
    }
  }, [shown, laidOut, fit]);
  const showCard = useCallback(
    (cardId: string) => {
      const card = centerOn(cardId);
      if (card !== undefined) {
        pointOutCard(card, card.closest<HTMLElement>(".react-flow__node") ?? card);
      } else if (cardsIn(board, leftOut).some(({ id }) => id === cardId)) {
        // Nowhere in the tree to show it.
        editCard(cardId);
      }
    },
    [centerOn, board, leftOut, editCard],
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
        return undefined;
      }
      const box = view.current.getBoundingClientRect();
      const area = {
        x: covered.left,
        y: covered.top,
        width: box.right - covered.left,
        height: box.bottom - covered.top,
      };
      const zoom = getZoom();
      const shownZoom = revealZoom(area, windowRect, CARD_NODE_SIZE.width, zoom);
      const spot = revealSpot(area, windowRect, card.getBoundingClientRect(), shownZoom / zoom);
      if (spot !== undefined) {
        centerOn(cardId, spot, shownZoom);
      }
      return card;
    },
    [centerOn, getZoom, view, covered],
  );
  useRevealMatch(centerOn);
  const revealing = useRevealOpenedCard(board.id, revealCard);
  // A card shown as the tree opens decides where it looks, at a zoom to read it at, instead of
  // fitting the whole tree, which React Flow would do after it and far out on a big tree.
  const [fitsFirst] = useState(
    () => leftAt === undefined && (revealing === undefined || !(revealing in layout.cards)),
  );
  const addDependency = useAddDependency(board.id);
  const removeDependency = useRemoveDependency(board.id);
  const graph = useMemo(() => graphOf(board), [board]);
  const placedNodes = useMemo(() => treeNodes(board, layout), [board, layout]);
  useShownOrder(useMemo(() => readingOrder(placedNodes), [placedNodes]));
  const edits = useTreeEdits(board, layout, leftOut, {
    arrangement,
    shownGroups,
    onArrange: (next, inViewAs) => {
      fittedTo.current = shownAs(next, inViewAs);
      onArrangementChange(next);
    },
    onOwnTreeChange: setOwnTree,
    savedTrees,
    confirmReplacing: (opening) =>
      new Promise((answer) => setReplacing({ open: true, opening, answer })),
  });
  const cardMoves = useCardMoves(board, layout, leftOut, isCustom, edits.edit);
  const groupMoves = useGroupMoves(board, layout, leftOut, shownGroups, isCustom, edits.edit);
  const moved = useMemo(
    () => ({ ...cardMoves.moved, ...groupMoves.movedCards }),
    [cardMoves.moved, groupMoves.movedCards],
  );

  function arrange(next: TreeArrangement): void {
    if (!sameArrangement(next, arrangement)) {
      onArrangementChange(next);
      undoHistory?.record(board.id, arrangingTreeStep(arrangement, next));
    }
  }
  const movedNodes = useMemo(() => withNodesMoved(placedNodes, moved), [placedNodes, moved]);
  const selection = useTreeSelection(movedNodes);
  const nodes = useMemo(
    () => withNodesSelected(movedNodes, selection.cards.ids),
    [movedNodes, selection.cards.ids],
  );
  const placedEdges = useMemo(
    () => treeEdges(board, layout, selection.edgeIds),
    [board, layout, selection.edgeIds],
  );
  // Whether a dialog asks the name of a group to add, and where it goes.
  const [namingGroup, setNamingGroup] = useState(false);
  const [newGroupAt, setNewGroupAt] = useState<Rect>({ x: 0, y: 0, ...NEW_GROUP_SIZE });
  const { onContextMenu, menu } = useTreeContextMenu();
  const { cardId: cardUnderMenu } = menu.at;
  const cardsForGroup =
    cardUnderMenu === undefined || selection.cards.ids.has(cardUnderMenu)
      ? [...selection.cards.ids]
      : [cardUnderMenu];

  async function changeGroups(
    action: string,
    groups: (current: readonly TreeGroup[]) => readonly TreeGroup[],
  ): Promise<void> {
    try {
      await edits.edit({ action, groups });
    } catch (error) {
      toast.error("Could not change the group.", { description: errorMessage(error) });
    }
  }

  /** Asks the name of a group around the cards, or without any, with its corner at `at`. */
  function askNewGroup(cardIds: readonly string[], at: Point): void {
    const spots = cardIds.flatMap((id) => layout.cards[id] ?? []);
    setNewGroupAt(rectAround(spots) ?? { ...screenToFlowPosition(at), ...NEW_GROUP_SIZE });
    setNamingGroup(true);
  }

  function addGroup(name: string): void {
    void changeGroups(`adding the group ${name}`, (current) =>
      withGroupAdded(current, name, newGroupAt),
    );
  }

  const edges = useMemo(() => withRoutesDropped(placedEdges, moved), [placedEdges, moved]);
  const moving = Object.keys(moved).length > 0;
  const leftOutPlaced = useMemo(
    () =>
      arrangement.kind === "custom"
        ? cardsIn(board, leftOut).filter(({ treeSpot }) => treeSpot !== null)
        : [],
    [arrangement.kind, board, leftOut],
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
    <BlockerLinksProvider>
      <ShowCardProvider showCard={showCard}>
        <ReactFlow<CardNode, DependencyEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={(changes) => {
            const positions = changes.getByType("position");
            if (positions.length > 0) {
              cardMoves.onMove(positions);
            }
            const selections = changes.getByType("select");
            if (selections.length > 0) {
              selection.selectCards(selections);
            }
          }}
          onNodeDragStop={() => void cardMoves.onDrop()}
          {...modeProps(mode, panButtons)}
          {...(mode === "select" ? { onNodeClick: selection.onNodeClick } : {})}
          selectionMode={SelectionMode.Partial}
          // Shift extends the selection instead, and boxes start on the background without it.
          selectionKeyCode={null}
          // The viewer's own keys do these: see `usePanButtons`, and `TreeControls` for Delete.
          panActivationKeyCode={null}
          deleteKeyCode={null}
          onSelectionStart={selection.onSelectionStart}
          onSelectionEnd={selection.onSelectionEnd}
          ariaLabelConfig={ARIA_LABELS}
          // A click that slips a little is no move.
          nodeDragThreshold={5}
          snapToGrid
          snapGrid={SNAP_GRID}
          noPanClassName={NO_PAN_CLASS}
          className={groupMoves.isMoving ? "moving-group" : ""}
          onEdgesChange={(changes) => {
            const selections = changes.getByType("select");
            if (selections.length > 0) {
              selection.selectEdges(selections);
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
          onContextMenu={(event) => {
            const cardId = onContextMenu(event);
            // As in a file explorer, a right click on a selected card is about all of them.
            if (mode === "select" && cardId !== undefined && !selection.cards.ids.has(cardId)) {
              selection.selectOnly(cardId);
            }
          }}
          zoomOnDoubleClick={false}
          onNodeDoubleClick={(_event, { id }) => {
            if (!isPendingCard(id)) {
              editCard(id);
            }
          }}
          // The settings window's About tab credits React Flow instead.
          proOptions={PRO_OPTIONS}
          fitView={fitsFirst}
          fitViewOptions={fitViewOptions}
          {...(leftAt === undefined ? {} : { defaultViewport: leftAt })}
          {...ZOOM_LIMITS}
        >
          <Background gap={TREE_GRID} />
          {shownGroups.length > 0 && (
            <ViewportPortal>
              <TreeGroupBoxes moves={groupMoves} editable={mode === "select"} />
            </ViewportPortal>
          )}
          {moving && leftOutPlaced.length > 0 && (
            <ViewportPortal>
              <LeftOutOutlines cards={leftOutPlaced} />
            </ViewportPortal>
          )}
          <TreeControls
            fitViewOptions={fitViewOptions}
            mode={mode}
            onModeChange={onModeChange}
            onRemoveLinks={() =>
              void deleteElements({ edges: [...selection.edgeIds].map((id) => ({ id })) })
            }
            arranging={{
              board,
              layout,
              arrangement,
              onArrangementChange: arrange,
              ownTree,
              shownGroups,
              onOwnTreeChange: (next) => {
                fittedTo.current = shownAs(arrangement, next.savedId);
                setOwnTree(next);
              },
              savedTrees,
              edits,
            }}
          />
          <TreeAddCard
            board={board}
            tagIds={newCardTags}
            hidden={hidden}
            showNewCard={showNewCard}
          />
          <TreeHint board={board} graph={graph} />
        </ReactFlow>
        <TreeContextMenu
          menu={menu}
          group={groupMoves.shown.find(({ id }) => id === menu.at.groupId)}
          onGroupColorChange={groupMoves.recolor}
          onDeleteGroup={({ id, name }) =>
            void changeGroups(`deleting the group ${name}`, (current) =>
              current.filter((group) => group.id !== id),
            )
          }
          cardIds={cardsForGroup}
          canAddGroup={shownGroups.length < MAX_TREE_GROUPS}
          onAddGroup={askNewGroup}
        />
        {replacing !== undefined && (
          <ConfirmDialog
            open={replacing.open}
            onOpenChange={(open) => {
              if (!open) {
                replacing.answer(false);
              }
              setReplacing({ ...replacing, open });
            }}
            title={`Open ${replacing.opening.name}?`}
            description="Your current arrangement has unsaved changes."
            confirmLabel="Open it"
            onConfirm={() => replacing.answer(true)}
          />
        )}
        <NameDialog
          open={namingGroup}
          onOpenChange={setNamingGroup}
          title="New group"
          maxLength={MAX_GROUP_NAME_LENGTH}
          submitLabel="Add"
          onSubmit={async (name) => addGroup(name)}
        />
      </ShowCardProvider>
    </BlockerLinksProvider>
  );
});

/** What tells arrangements the view is fitted to apart: which one shows, and which saved one. */
function shownAs(arrangement: TreeArrangement, savedId: string | null): string {
  const stored = storedArrangement(arrangement);
  return arrangement.kind === "custom" && savedId !== null ? `${stored}/${savedId}` : stored;
}

/**
 * Outlines of the cards the tree leaves out, at the places the viewer gave them, so cards on the
 * move can keep clear of them.
 */
function LeftOutOutlines({ cards }: { cards: readonly Card[] }) {
  return cards.map(({ id, title, treeSpot }) =>
    treeSpot === null ? null : (
      <div
        key={id}
        aria-hidden
        className="absolute top-0 left-0 rounded-lg border border-muted-foreground/50 border-dashed px-3 py-2 text-muted-foreground/70 text-sm"
        style={{ transform: `translate(${treeSpot.x}px, ${treeSpot.y}px)`, ...CARD_NODE_SIZE }}
      >
        <p className="line-clamp-2 leading-snug">{title}</p>
      </div>
    ),
  );
}

/**
 * Fits the tree into what the sidebar and the bar leave of the screen, never zooming past full
 * size, so a lone card doesn't fill it. It leaves room for how far lanes and groups reach past the
 * cards (`reach`), which React Flow doesn't know of.
 */
function fitViewOptionsFor(
  covered: CoveredEdges,
  { top, right, bottom, left }: ReturnType<typeof reachPast>,
): FitViewOptions {
  return {
    maxZoom: 1,
    padding: {
      top: `${covered.top + FIT_MARGIN_PX + top}px`,
      left: `${covered.left + FIT_MARGIN_PX + left}px`,
      right: `${FIT_MARGIN_PX + right}px`,
      bottom: `${FIT_MARGIN_PX + bottom}px`,
    },
  };
}

/**
 * Pans the tree in `view` to a laid out card, at `zoomTo` or keeping the zoom: its middle goes to
 * `at`, a spot on the screen, by default the middle of the part of the view the sidebar and the bar
 * leave (`covered`). Returns the card's element, or undefined when the tree doesn't show the card
 * (yet).
 */
function useCenterOnCard(
  view: RefObject<HTMLElement | null>,
  covered: CoveredEdges,
): (cardId: string, at?: Point, zoomTo?: number) => HTMLElement | undefined {
  const { getInternalNode, getZoom, setCenter } = useReactFlow();
  return useCallback(
    (cardId: string, at?: Point, zoomTo?: number) => {
      const node = getInternalNode(cardId);
      const card = view.current === null ? undefined : cardElementIn(view.current, cardId);
      if (view.current === null || node === undefined || card === undefined) {
        return undefined;
      }
      const box = view.current.getBoundingClientRect();
      const spot = at ?? { x: (covered.left + box.right) / 2, y: (covered.top + box.bottom) / 2 };
      const { x, y } = node.internals.positionAbsolute;
      const zoom = zoomTo ?? getZoom();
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

/**
 * How to use the tree, or while a link is dragged, what dropping it would do. Phones only get the
 * latter: the rest is about the mouse, and would cover their tree.
 */
function TreeHint({ board, graph }: { board: BoardDetail; graph: DependencyGraph }) {
  const narrow = useNarrowScreen();
  const connection = useConnection();
  const hint = connection.inProgress ? hintOf(board, graph, connection) : undefined;

  return (
    <Panel position="top-center" className="max-w-md">
      {/* Always there, so screen readers announce what it says. */}
      <p
        role="status"
        className={cn(
          hint === undefined
            ? "sr-only"
            : "rounded-md border bg-card/90 px-3 py-1.5 text-center text-sm shadow-xs",
          hint?.refused ? "border-destructive text-destructive" : "text-muted-foreground",
        )}
      >
        {hint?.text}
      </p>
      {hint === undefined && !narrow && <TreeHelp />}
    </Panel>
  );
}

function CardNodeView({
  selected,
  data: { card, column, blockers, levels, tags },
}: NodeProps<CardNode>) {
  const searchMark = useSearchMark(card.id);
  return (
    <div
      {...cardMark(card.id)}
      {...searchMark}
      className={cn(
        // React Flow turns pointer events off on nodes that can't be dragged, as new ones.
        "pointer-events-auto flex size-full flex-col justify-between gap-1 rounded-lg border px-3 py-2 shadow-xs",
        column.category === "done"
          ? "border-emerald-500/60"
          : "border-border dark:border-muted-foreground/40",
        card.locked ? "border-dashed bg-muted text-muted-foreground dark:bg-background" : "bg-card",
        selected && "border-primary ring-1 ring-primary",
      )}
    >
      <Handle type="target" position={Position.Left} className={HANDLE_CLASS} />
      <div className="flex items-start gap-1">
        <p className="line-clamp-2 flex-1 font-medium text-sm leading-snug">
          {card.title}
          {selected && <span className="sr-only"> (selected)</span>}
        </p>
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

/**
 * A link along its route, which, selected, offers a button that removes it and an arrow near each
 * end that shows the card at the other.
 */
function DependencyEdgeView({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  selected,
  data,
}: EdgeProps<DependencyEdge>) {
  const blocking = useIsBlockingLink(source, target);
  // A link added since the layout, or of a card on the move, steps to its cards until the next
  // layout routes it.
  const route =
    data?.route ?? stepRoute({ x: sourceX, y: sourceY }, { x: targetX, y: targetY }, STEP_OFFSET);

  return (
    <>
      <BaseEdge
        id={id}
        data-blocking={blocking ? "" : undefined}
        path={roundedPath(route, EDGE_CORNER_RADIUS)}
        className={cn(
          edgeStroke(selected === true || blocking, data),
          data?.gating === false && "[stroke-dasharray:4_4]",
        )}
      />
      {selected === true && (
        <LinkToolbar edgeId={id} route={route} prerequisiteId={source} dependentId={target} />
      )}
    </>
  );
}

const EDGE_CORNER_RADIUS = 8;
/** How far out from its cards a link that steps to them turns, as React Flow's smooth steps. */
const STEP_OFFSET = 20;
/**
 * Round and opaque, so the link doesn't show through, and small, so all three fit between cards
 * side by side.
 */
const LINK_BUTTON_CLASS =
  "size-5 rounded-full bg-card shadow-xs hover:bg-muted dark:bg-card dark:hover:bg-muted";
/** How far along a link from its card the arrow at that end sits, on the screen. */
const ARROW_REACH = 22;
/** How long a link has to be on the screen for its arrows to sit near its ends. */
const SPREAD_MIN_LENGTH = 104;

/**
 * A selected link's buttons: one in its middle that removes it, and an arrow near each end,
 * pointing along it, that shows the card at the other end, which the tree pans to and focuses.
 * On a link too short on the screen for them, the arrows go beside the middle button.
 */
function LinkToolbar({
  edgeId,
  route,
  prerequisiteId,
  dependentId,
}: {
  edgeId: string;
  route: readonly Point[];
  prerequisiteId: string;
  dependentId: string;
}) {
  const { deleteElements } = useReactFlow();
  const zoom = useViewportStore(({ transform }) => transform[2]);
  const showCard = useShowCard();
  const prerequisite = useNodesData<CardNode>(prerequisiteId);
  const dependent = useNodesData<CardNode>(dependentId);
  const reach = ARROW_REACH / zoom;
  const ends = {
    // Each arrow sits at its own end, leading to the card at the other.
    prerequisite: { spot: spotAlong(route, reach), to: dependent },
    dependent: { spot: spotAlong(route.toReversed(), reach), to: prerequisite },
  };
  const middle = midpointOf(route);

  function arrowAt(end: keyof typeof ends) {
    const { spot, to } = ends[end];
    if (to === null || showCard === undefined) {
      return null;
    }
    const label = `Go to "${to.data.card.title}"`;
    return (
      <Button
        size="icon-xs"
        variant="outline"
        className={LINK_BUTTON_CLASS}
        aria-label={label}
        title={label}
        onClick={() => showCard(to.id)}
      >
        <ArrowRightIcon aria-hidden style={{ rotate: `${spot.heading}deg` }} />
      </Button>
    );
  }

  const remove = (
    <Button
      size="icon-xs"
      variant="outline"
      className={LINK_BUTTON_CLASS}
      aria-label="Remove link"
      title="Remove link"
      onClick={() => void deleteElements({ edges: [{ id: edgeId }] })}
    >
      <XIcon aria-hidden />
    </Button>
  );

  if (pathLength(route) * zoom < SPREAD_MIN_LENGTH) {
    return (
      <EdgeToolbar edgeId={edgeId} x={middle.x} y={middle.y} className="flex gap-0.5">
        {arrowAt("dependent")}
        {remove}
        {arrowAt("prerequisite")}
      </EdgeToolbar>
    );
  }
  return (
    <>
      <EdgeToolbar edgeId={edgeId} x={ends.dependent.spot.x} y={ends.dependent.spot.y}>
        {arrowAt("dependent")}
      </EdgeToolbar>
      <EdgeToolbar edgeId={edgeId} x={middle.x} y={middle.y}>
        {remove}
      </EdgeToolbar>
      <EdgeToolbar edgeId={edgeId} x={ends.prerequisite.spot.x} y={ends.prerequisite.spot.y}>
        {arrowAt("prerequisite")}
      </EdgeToolbar>
    </>
  );
}

/**
 * Done prerequisites draw green; a highlighted link, selected or blocking the card of an open
 * lock, stands out over both.
 */
function edgeStroke(highlighted: boolean, data: DependencyEdgeData | undefined): string {
  if (highlighted) {
    return "stroke-primary stroke-2";
  }
  if (data?.met) {
    return "stroke-emerald-500 stroke-[1.5]";
  }
  return "stroke-muted-foreground/60 stroke-[1.5]";
}
