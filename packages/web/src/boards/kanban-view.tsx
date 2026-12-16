import { CollisionPriority } from "@dnd-kit/abstract";
import { DragDropProvider, useDragOperation, useDroppable } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import type { BoardDetail, Column } from "@kanbranch/api-client";
import { ApiError, PROBLEM_TYPES } from "@kanbranch/api-client";
import { PlusIcon, Settings2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { NameForm } from "@/components/name-form";
import { badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useReturnFocus } from "@/components/use-return-focus";
import { cn } from "@/lib/utils";
import { boardLanes, type CardTile, type Lane, titleOf } from "./board-lanes";
import { EditCardButton, useEditCard } from "./card-actions";
import { MAX_TITLE_LENGTH } from "./card-edits";
import { type CardPlacement, moveVerdict } from "./card-moves";
import { CategoryDot } from "./category-dot";
import { PENDING_COLUMN_ID } from "./column-edits";
import { ColumnSheet, type ColumnTarget } from "./column-sheet";
import { LockMark } from "./lock-mark";
import { useCardDrag } from "./use-card-drag";
import { useCreateCard } from "./use-card-edits";
import { useMoveCard } from "./use-move-card";

/** Draggable type of cards, so lanes only take cards. */
const CARD = "card";

/** Whether a dragged card may be dropped into a lane. */
type DropCheck = (cardId: string) => boolean;

/**
 * Kanban view of a board. Cards move by drag and drop, with the mouse, touch or keyboard;
 * a lane that the board's lock policy closes to a locked card refuses it while dragging.
 * A double click on a card edits it. Columns are added and changed from a side panel.
 */
export function KanbanView({ board }: { board: BoardDetail }) {
  const moveCard = useMoveCard(board.id);
  const [columnTarget, setColumnTarget] = useState<ColumnTarget | undefined>(undefined);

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
          description: errorMessage(error),
        });
      }
    }
  }

  const { order, handlers } = useCardDrag(board, place);

  return (
    <DragDropProvider {...handlers}>
      <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto p-(--ws-bar-top)">
        {boardLanes(board, order).map((lane) => (
          <LaneView
            key={lane.column.id}
            lane={lane}
            accepts={(cardId) => moveVerdict(board, cardId, lane.column.id) !== "blocked"}
            onEdit={() => setColumnTarget({ kind: "column", id: lane.column.id })}
          />
        ))}
        <Button
          variant="ghost"
          className="w-72 shrink-0 justify-start text-muted-foreground"
          onClick={() => setColumnTarget({ kind: "new" })}
        >
          <PlusIcon data-icon="inline-start" aria-hidden />
          Add column
        </Button>
      </div>
      <ColumnSheet board={board} target={columnTarget} onClose={() => setColumnTarget(undefined)} />
    </DragDropProvider>
  );
}

function LaneView({
  lane: { column, tiles },
  accepts,
  onEdit,
}: {
  lane: Lane;
  accepts: DropCheck;
  /** Opens the column's settings. */
  onEdit: () => void;
}) {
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
      data-slot="lane"
      aria-labelledby={headingId}
      className={cn(
        "glass-sidebar glass-lane flex max-h-full w-72 shrink-0 flex-col gap-2 p-2 transition-opacity",
        closed && "opacity-50",
      )}
    >
      <header className="flex items-center gap-2 px-1 py-0.5">
        <CategoryDot category={column.category} />
        <h2 id={headingId} className="font-medium text-sm">
          {column.name}
        </h2>
        <span className="ml-auto text-muted-foreground text-xs">{tiles.length}</span>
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
      {/* Padded by the width of the cards' outline, which its scrolling would cut off. */}
      <ol className="-m-px flex min-h-12 flex-col gap-2 overflow-y-auto p-px">
        {tiles.map((tile, index) => (
          <li key={tile.card.id}>
            <CardTileView tile={tile} index={index} columnId={column.id} accepts={accepts} />
          </li>
        ))}
      </ol>
      {column.id !== PENDING_COLUMN_ID && <AddCard column={column} />}
    </section>
  );
}

/** A button at the foot of a lane that opens a field for new cards, one after another. */
function AddCard({ column }: { column: Column }) {
  const [adding, setAdding] = useState(false);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const createCard = useCreateCard(column.boardId);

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
        onSubmit={(title) => createCard.mutateAsync({ columnId: column.id, title })}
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

function CardTileView({
  tile: { card, waitingOn, blockers },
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
  const edit = useEditCard(card);
  const hasContent = card.description !== "" || waitingOn !== undefined;

  return (
    <Card
      ref={ref}
      size="sm"
      className={cn(
        "cursor-grab select-none",
        card.locked && "bg-lane text-muted-foreground",
        isDragging && "cursor-grabbing shadow-lg",
      )}
      onDoubleClick={edit}
    >
      <CardHeader>
        <CardTitle>{card.title}</CardTitle>
        <CardAction className="flex items-center gap-1">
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
            <p className="line-clamp-2 text-muted-foreground">{card.description}</p>
          )}
          {waitingOn !== undefined && <p className="text-xs">Waiting on {waitingOn}</p>}
        </CardContent>
      )}
    </Card>
  );
}
