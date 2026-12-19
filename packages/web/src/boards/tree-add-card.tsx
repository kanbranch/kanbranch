import type { BoardDetail, Column } from "@kanbranch/api-client";
import { Panel, useInternalNode, useReactFlow } from "@xyflow/react";
import { PlusIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { NameForm } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useReturnFocus } from "@/components/use-return-focus";
import { columnForNewCard, MAX_TITLE_LENGTH } from "./card-edits";
import { CARD_NODE_SIZE } from "./tree-layout";
import { useCreateCard } from "./use-card-edits";

/** How long the tree takes to pan to a card. */
export const PAN_DURATION_MS = 300;

/**
 * Adds cards from the tree view, by default to the board's first not-started column. Once a
 * new card is laid out, the tree pans to it. Renders inside React Flow, whose viewport it moves.
 */
export function TreeAddCard({ board }: { board: BoardDetail }) {
  const [adding, setAdding] = useState(false);
  const [chosenColumnId, setChosenColumnId] = useState<string | undefined>(undefined);
  const [arrivingCardId, setArrivingCardId] = useState<string | undefined>(undefined);
  const addButton = useReturnFocus<HTMLButtonElement>(adding);
  const column = columnForNewCard(board, chosenColumnId);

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
        onChooseColumn={setChosenColumnId}
        onAdded={setArrivingCardId}
        onClose={() => setAdding(false)}
      />
    );
  } else {
    content = (
      <Button ref={addButton} variant="outline" size="sm" onClick={() => setAdding(true)}>
        <PlusIcon data-icon="inline-start" aria-hidden />
        Add card
      </Button>
    );
  }

  return (
    <>
      <Panel position="top-left">{content}</Panel>
      {arrivingCardId !== undefined && (
        <PanToCard
          key={arrivingCardId}
          cardId={arrivingCardId}
          onPanned={() => setArrivingCardId(undefined)}
        />
      )}
    </>
  );
}

function NewCardForm({
  board,
  column,
  onChooseColumn,
  onAdded,
  onClose,
}: {
  board: BoardDetail;
  column: Column;
  onChooseColumn: (columnId: string) => void;
  /** Called with the id the API gave each new card. */
  onAdded: (cardId: string) => void;
  onClose: () => void;
}) {
  const createCard = useCreateCard(board.id);
  const columnFieldId = useId();

  async function add(title: string): Promise<void> {
    const card = await createCard.mutateAsync({ columnId: column.id, title });
    onAdded(card.id);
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
              {option.name}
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

/** Centers the tree on the card `cardId` once it is laid out, keeping the zoom. */
function PanToCard({ cardId, onPanned }: { cardId: string; onPanned: () => void }) {
  const position = useInternalNode(cardId)?.internals.positionAbsolute;
  const { getZoom, setCenter } = useReactFlow();

  useEffect(() => {
    if (position === undefined) {
      return;
    }
    void setCenter(position.x + CARD_NODE_SIZE.width / 2, position.y + CARD_NODE_SIZE.height / 2, {
      zoom: getZoom(),
      duration: PAN_DURATION_MS,
    });
    onPanned();
  }, [position, getZoom, setCenter, onPanned]);

  return null;
}
