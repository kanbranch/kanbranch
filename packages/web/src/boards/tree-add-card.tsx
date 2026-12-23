import type { BoardDetail, Column } from "@kanbranch/api-client";
import { Panel, useInternalNode } from "@xyflow/react";
import { PlusIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useReturnFocus } from "@/components/use-return-focus";
import { columnForNewCard, MAX_TITLE_LENGTH } from "./card-edits";
import { type HiddenColumns, leftOutColumns } from "./hidden-columns";
import { useCreateCard } from "./use-card-edits";

/**
 * Adds cards from the tree view, by default to the board's first not-started column outside the
 * columns it hides (`hidden`), each with the tags `tagIds`. Once a new card is laid out,
 * `showNewCard` brings it into sight, unless the tree leaves out its column, which a toast says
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
  hidden: HiddenColumns;
  /** Brings a laid out card into sight and outlines it, leaving the focus in the form. */
  showNewCard: (cardId: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [chosenColumnId, setChosenColumnId] = useState<string | undefined>(undefined);
  const [arrivingCardId, setArrivingCardId] = useState<string | undefined>(undefined);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const column = columnForNewCard(board, chosenColumnId, hidden.ids);

  let content: ReactNode;
  if (column === undefined) {
    content = (
      <p className="text-muted-foreground text-sm">Add a column in the kanban view to add cards.</p>
    );
  } else if (adding) {
    content = (
      <NewCardForm
        board={board}
        column={column}
        tagIds={tagIds}
        hidden={hidden}
        onChooseColumn={setChosenColumnId}
        onAdded={setArrivingCardId}
        onClose={() => setAdding(false)}
      />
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

function NewCardForm({
  board,
  column,
  tagIds,
  hidden,
  onChooseColumn,
  onAdded,
  onClose,
}: {
  board: BoardDetail;
  column: Column;
  tagIds: ReadonlySet<string>;
  hidden: HiddenColumns;
  onChooseColumn: (columnId: string) => void;
  /** Called with the id the API gave each new card the tree shows. */
  onAdded: (cardId: string) => void;
  onClose: () => void;
}) {
  const createCard = useCreateCard(board.id);
  const columnFieldId = useId();

  async function add(title: string): Promise<void> {
    const card = await createCard.mutateAsync({
      columnId: column.id,
      title,
      ...(tagIds.size > 0 && { tagIds: [...tagIds] }),
    });
    if (leftOutColumns(hidden).has(column.id)) {
      toast.info(`Added "${title}" to ${column.name}, which the tree hides.`);
    } else {
      onAdded(card.id);
    }
  }

  return (
    <fieldset
      aria-label="New card"
      className="flex w-80 flex-col gap-3 rounded-lg border bg-background p-3 shadow-xs"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={columnFieldId}>Column</Label>
        <NativeSelect
          id={columnFieldId}
          className="w-full"
          value={column.id}
          onChange={(event) => onChooseColumn(event.target.value)}
        >
          {board.columns.map((option) => (
            <NativeSelectOption key={option.id} value={option.id}>
              {hidden.ids.has(option.id) ? `${option.name} (hidden)` : option.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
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
    </fieldset>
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
