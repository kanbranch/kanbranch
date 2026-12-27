import type { BoardDetail, Column } from "@kanbranch/api-client";
import { Panel, useInternalNode } from "@xyflow/react";
import { PlusIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useReturnFocus } from "@/components/use-return-focus";
import { columnForNewCard, MAX_TITLE_LENGTH } from "./card-edits";
import { ColumnField } from "./column-field";
import type { Point } from "./tree-shape";
import { useCreateCard, useCreateCardAt } from "./use-card-edits";

/**
 * Adds cards from the tree view, by default to the board's first not-started column outside the
 * columns it hides (`hidden`), each with the tags `tagIds`. Once a new card is laid out,
 * `showNewCard` brings it into sight, unless the tree hides its column, which a toast says
 * instead. Renders inside React Flow, whose nodes it waits for.
 */
export function TreeAddCard({
  board,
  tagIds,
  hidden,
  showNewCard,
}: {
  board: BoardDetail;
  tagIds: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  /** Brings a laid out card into sight and outlines it, leaving the focus in the form. */
  showNewCard: (cardId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [chosenColumnId, setChosenColumnId] = useState<string | undefined>(undefined);
  const [arrivingCardId, setArrivingCardId] = useState<string | undefined>(undefined);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const column = columnForNewCard(board, chosenColumnId, hidden);

  let content: ReactNode;
  if (column === undefined) {
    content = (
      <p className="text-muted-foreground text-sm">Add a column in the kanban view to add cards.</p>
    );
  } else if (adding) {
    content = (
      <fieldset
        aria-label="New card"
        className="flex w-80 flex-col gap-3 rounded-lg border bg-background p-3 shadow-xs"
      >
        <NewCardFields
          board={board}
          column={column}
          tagIds={tagIds}
          hidden={hidden}
          onChooseColumn={setChosenColumnId}
          onAdded={(cardId) => cardId !== undefined && setArrivingCardId(cardId)}
          onClose={() => setAdding(false)}
        />
      </fieldset>
    );
  } else {
    content = (
      <Button
        ref={addButton}
        variant="outline"
        size="sm"
        // Opaque, over the dots and the cards that pass under it.
        className="bg-card shadow-xs hover:bg-accent dark:bg-card dark:hover:bg-accent"
        onClick={() => setAdding(true)}
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        Add card
      </Button>
    );
  }

  return (
    <>
      <Panel position="top-left">{content}</Panel>
      {arrivingCardId !== undefined && (
        <ShowWhenLaidOut
          key={arrivingCardId}
          cardId={arrivingCardId}
          show={showNewCard}
          onShown={() => setArrivingCardId(undefined)}
        />
      )}
    </>
  );
}

/**
 * Asks for a card to add from the tree's menu, by default to the same column as `TreeAddCard`, and
 * closes once it is added. It goes to `spot` in the viewer's own arrangement, or without one where
 * the tree lays it out. `showNewCard` then points it out.
 */
export function NewCardDialog({
  open,
  onOpenChange,
  board,
  tagIds,
  hidden,
  spot,
  showNewCard,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  board: BoardDetail;
  tagIds: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  spot: Point | undefined;
  showNewCard: (cardId: string) => void;
}) {
  const content = useRef<HTMLDivElement>(null);
  const [chosenColumnId, setChosenColumnId] = useState<string>();
  const [arrivingCardId, setArrivingCardId] = useState<string>();
  const column = columnForNewCard(board, chosenColumnId, hidden);

  return (
    <>
      <Dialog open={open && column !== undefined} onOpenChange={onOpenChange}>
        <DialogContent
          ref={content}
          // The title, rather than the column before it.
          initialFocus={() => content.current?.querySelector<HTMLElement>("[data-slot=input]")}
        >
          <DialogHeader>
            <DialogTitle>New card</DialogTitle>
          </DialogHeader>
          {column !== undefined && (
            <NewCardFields
              board={board}
              column={column}
              tagIds={tagIds}
              hidden={hidden}
              spot={spot}
              onChooseColumn={setChosenColumnId}
              onAdded={(cardId) => {
                setArrivingCardId(cardId);
                onOpenChange(false);
              }}
              onClose={() => onOpenChange(false)}
            />
          )}
        </DialogContent>
      </Dialog>
      {arrivingCardId !== undefined && (
        <ShowWhenLaidOut
          key={arrivingCardId}
          cardId={arrivingCardId}
          show={showNewCard}
          onShown={() => setArrivingCardId(undefined)}
        />
      )}
    </>
  );
}

function NewCardFields({
  board,
  column,
  tagIds,
  hidden,
  spot,
  onChooseColumn,
  onAdded,
  onClose,
}: {
  board: BoardDetail;
  column: Column;
  tagIds: ReadonlySet<string>;
  hidden: ReadonlySet<string>;
  /** Where the card goes in the viewer's own arrangement, or undefined to let the tree place it. */
  spot?: Point | undefined;
  onChooseColumn: (columnId: string) => void;
  /** Called with the id the API gave each new card, or undefined for one the tree hides. */
  onAdded: (cardId: string | undefined) => void;
  onClose: () => void;
}) {
  const createCard = useCreateCard(board.id);
  const createCardAt = useCreateCardAt(board.id);

  async function add(title: string): Promise<void> {
    const newCard = {
      columnId: column.id,
      title,
      ...(tagIds.size > 0 && { tagIds: [...tagIds] }),
    };
    const card = await (spot === undefined
      ? createCard.mutateAsync(newCard)
      : createCardAt.mutateAsync({ card: newCard, spot }));
    if (hidden.has(column.id)) {
      toast.info(`Added "${title}" to ${column.name}, which the tree hides.`);
      onAdded(undefined);
    } else {
      onAdded(card.id);
    }
  }

  return (
    <>
      <ColumnField board={board} columnId={column.id} hidden={hidden} onChange={onChooseColumn} />
      <NameForm
        label="Title"
        placeholder="Card title"
        maxLength={MAX_TITLE_LENGTH}
        submitLabel="Add"
        pendingLabel="Adding..."
        focusOnMount
        onSubmit={add}
        onCancel={onClose}
      />
    </>
  );
}

/** Calls `show` with the card `cardId` once the tree has laid it out. */
function ShowWhenLaidOut({
  cardId,
  show,
  onShown,
}: {
  cardId: string;
  show: (cardId: string) => void;
  onShown: () => void;
}) {
  const laidOut = useInternalNode(cardId) !== undefined;

  useEffect(() => {
    if (laidOut) {
      show(cardId);
      onShown();
    }
  }, [laidOut, cardId, show, onShown]);

  return null;
}
