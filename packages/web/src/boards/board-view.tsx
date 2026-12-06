import { CollisionPriority } from "@dnd-kit/abstract";
import { DragDropProvider, useDragOperation, useDroppable } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import type { ColumnCategory } from "@kanbranch/core";
import { LockIcon } from "lucide-react";
import { toast } from "sonner";
import { ApiError, PROBLEM_TYPES } from "@/api/client";
import type { BoardDetail } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { boardLanes, type CardTile, type Lane } from "./board-lanes";
import { type CardPlacement, moveVerdict } from "./card-moves";
import { useCardDrag } from "./use-card-drag";
import { useMoveCard } from "./use-move-card";

const CATEGORY_DOT: Record<ColumnCategory, string> = {
  not_started: "bg-muted-foreground/40",
  active: "bg-sky-500",
  done: "bg-emerald-500",
};

/** Draggable type of cards, so lanes only take cards. */
const CARD = "card";

/** Whether a dragged card may be dropped into a lane. */
type DropCheck = (cardId: string) => boolean;

/**
 * Kanban view of a board. Cards move by drag and drop, with the mouse, touch or keyboard;
 * a lane that the board's lock policy closes to a locked card refuses it while dragging.
 */
export function BoardView({ board }: { board: BoardDetail }) {
  const moveCard = useMoveCard(board.id);

  async function place(placement: CardPlacement): Promise<void> {
    const title = titleOf(board, placement.cardId);
    try {
      const moved = await moveCard.mutateAsync(placement);
      if (moved.warnings.length > 0) {
        toast.warning(`"${title}" is still locked.`, {
          description: "Its unlock rule is not met yet. This board lets it move anyway.",
        });
      }
    } catch (error) {
      if (error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.cardLocked) {
        toast.error(`"${title}" is locked.`, {
          description: "Finish what it waits on before moving it forward.",
        });
      } else {
        toast.error(`Could not move "${title}".`, {
          description: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const { order, handlers } = useCardDrag(board, place);

  return (
    <DragDropProvider {...handlers}>
      <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto p-4">
        {boardLanes(board, order).map((lane) => (
          <LaneView
            key={lane.column.id}
            lane={lane}
            accepts={(cardId) => moveVerdict(board, cardId, lane.column.id) !== "blocked"}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}

function LaneView({ lane: { column, tiles }, accepts }: { lane: Lane; accepts: DropCheck }) {
  const headingId = `column-${column.id}`;
  const { ref } = useDroppable({
    id: column.id,
    type: "column",
    accept: (source) => source.type === CARD && accepts(String(source.id)),
    collisionPriority: CollisionPriority.Low,
  });
  const { source } = useDragOperation();
  const closed = source?.type === CARD && !accepts(String(source.id));

  return (
    <section
      ref={ref}
      aria-labelledby={headingId}
      className={cn(
        "flex max-h-full w-72 shrink-0 flex-col gap-2 rounded-xl bg-muted/60 p-2 transition-opacity",
        closed && "opacity-50",
      )}
    >
      <header className="flex items-center gap-2 px-1 py-0.5">
        <span aria-hidden className={cn("size-2 rounded-full", CATEGORY_DOT[column.category])} />
        <h2 id={headingId} className="font-medium text-sm">
          {column.name}
        </h2>
        <span className="ml-auto text-muted-foreground text-xs">{tiles.length}</span>
      </header>
      {closed && (
        <p className="px-1 text-muted-foreground text-xs">Locked cards can't move here.</p>
      )}
      <ol className="flex min-h-12 flex-col gap-2 overflow-y-auto">
        {tiles.map((tile, index) => (
          <li key={tile.card.id}>
            <CardTileView tile={tile} index={index} columnId={column.id} accepts={accepts} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function CardTileView({
  tile: { card, waitingOn },
  index,
  columnId,
  accepts,
}: {
  tile: CardTile;
  index: number;
  columnId: string;
  accepts: DropCheck;
}) {
  const { ref, isDragging } = useSortable({
    id: card.id,
    index,
    group: columnId,
    type: CARD,
    accept: (source) => source.type === CARD && accepts(String(source.id)),
  });
  const hasContent = card.description !== "" || waitingOn.length > 0;

  return (
    <Card
      ref={ref}
      size="sm"
      className={cn(
        "cursor-grab",
        card.locked && "bg-muted/40 text-muted-foreground",
        isDragging && "cursor-grabbing shadow-lg",
      )}
    >
      <CardHeader>
        <CardTitle>{card.title}</CardTitle>
        {card.locked && (
          <CardAction>
            <Badge variant="outline">
              <LockIcon data-icon="inline-start" aria-hidden />
              Locked
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      {hasContent && (
        <CardContent className="flex flex-col gap-1">
          {card.description !== "" && (
            <p className="line-clamp-2 text-muted-foreground">{card.description}</p>
          )}
          {waitingOn.length > 0 && (
            <p className="text-xs">
              Waiting on {waitingOn.map((prerequisite) => prerequisite.title).join(", ")}
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function titleOf(board: BoardDetail, cardId: string): string {
  return board.cards.find((card) => card.id === cardId)?.title ?? "Card";
}
