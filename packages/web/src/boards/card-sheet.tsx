import type { BoardDetail, Card } from "@kanbranch/api-client";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  type CardText,
  cardChanges,
  dependentCount,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
} from "./card-edits";
import { useDeleteCard, useUpdateCard } from "./use-card-edits";

/**
 * Side panel to edit the title and description of the card `cardId`, or delete it, open while
 * it is set. It closes by itself if the card disappears, e.g. deleted by someone else.
 */
export function CardSheet({
  board,
  cardId,
  onClose,
}: {
  board: BoardDetail;
  cardId: string | undefined;
  onClose: () => void;
}) {
  const card = board.cards.find((candidate) => candidate.id === cardId);

  return (
    <Sheet
      open={card !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <SheetContent className="w-full sm:max-w-md">
        {card !== undefined && (
          <CardForm key={card.id} board={board} card={card} onDone={onClose} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function CardForm({ board, card, onDone }: { board: BoardDetail; card: Card; onDone: () => void }) {
  const [draft, setDraft] = useState<CardText>({
    title: card.title,
    description: card.description,
  });
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const updateCard = useUpdateCard(board.id);

  async function save(): Promise<void> {
    const changes = cardChanges(card, draft);
    setSaveError(undefined);
    try {
      if (changes !== undefined) {
        await updateCard.mutateAsync({ cardId: card.id, changes });
      }
      onDone();
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <SheetHeader>
        <SheetTitle>Edit card</SheetTitle>
        <SheetDescription>{card.title}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="card-title">Title</Label>
          <Input
            id="card-title"
            required
            maxLength={MAX_TITLE_LENGTH}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="card-description">Description</Label>
          <Textarea
            id="card-description"
            rows={6}
            maxLength={MAX_DESCRIPTION_LENGTH}
            className="max-h-96"
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
        </div>
        {saveError !== undefined && (
          <p role="alert" className="text-destructive">
            Could not save the card. {saveError}
          </p>
        )}
        <DeleteCard board={board} card={card} onDeleting={onDone} />
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button type="button" variant="outline" />}>Cancel</SheetClose>
        <Button type="submit" disabled={draft.title.trim() === "" || updateCard.isPending}>
          {updateCard.isPending ? "Saving..." : "Save"}
        </Button>
      </SheetFooter>
    </form>
  );
}

function DeleteCard({
  board,
  card,
  onDeleting,
}: {
  board: BoardDetail;
  card: Card;
  /** Called as the delete starts; the card leaves the board at once. */
  onDeleting: () => void;
}) {
  const deleteCard = useDeleteCard(board.id);
  const dependents = dependentCount(board, card.id);

  async function remove(): Promise<void> {
    onDeleting();
    try {
      await deleteCard.mutateAsync(card.id);
      toast.success(`Deleted "${card.title}".`);
    } catch (error) {
      toast.error(`Could not delete "${card.title}".`, { description: errorMessage(error) });
    }
  }

  return (
    <section
      aria-labelledby="delete-card"
      className="flex flex-col items-start gap-2 border-t pt-4"
    >
      <h3 id="delete-card" className="font-medium">
        Delete this card
      </h3>
      <p className="text-muted-foreground">{dependentsText(dependents)}</p>
      <ConfirmButton
        variant="destructive"
        label="Delete card"
        title={`Delete "${card.title}"?`}
        description={`${dependentsText(dependents)} This can't be undone.`}
        pending={deleteCard.isPending}
        onConfirm={() => void remove()}
      />
    </section>
  );
}

/** What deleting a card does to the cards that require it. */
function dependentsText(count: number): string {
  if (count === 0) {
    return "No other card requires it.";
  }
  const cards = count === 1 ? "1 card requires it" : `${count} cards require it`;
  return `${cards} and will stop waiting on it.`;
}
