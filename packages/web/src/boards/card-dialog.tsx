import type { BoardDetail, Card } from "@kanbranch/api-client";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  cardChanges,
  cardDraftOf,
  dependentCount,
  MAX_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
} from "./card-edits";
import { ruleDraftProblems } from "./rule-draft";
import { RuleFields } from "./rule-fields";
import { useDeleteCard, useUpdateCard } from "./use-card-edits";

/**
 * Dialog to edit the title, description and unlock rule of the card `cardId`, or delete it, open
 * while it is set. It closes by itself if the card disappears, e.g. deleted by someone else.
 */
export function CardDialog({
  board,
  cardId,
  onClose,
}: {
  board: BoardDetail;
  cardId: string | undefined;
  onClose: () => void;
}) {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  // Keeps the form in the dialog while it fades out, when there is no card anymore.
  const [shownCard, setShownCard] = useState(card);
  if (card !== undefined && card !== shownCard) {
    setShownCard(card);
  }

  return (
    <Dialog
      open={card !== undefined}
      onOpenChange={(open, { reason, event }) => {
        // After a double click on the Edit button, the second click lands outside the new dialog.
        const endsDoubleClick = reason === "outside-press" && event.detail > 1;
        if (!open && !endsDoubleClick) {
          onClose();
        }
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-lg">
        {shownCard !== undefined && (
          <CardForm key={shownCard.id} board={board} card={shownCard} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CardForm({ board, card, onDone }: { board: BoardDetail; card: Card; onDone: () => void }) {
  // What the form opened with, so saving sends only what was edited here and leaves alone what
  // others changed meanwhile.
  const [opened] = useState(() => cardDraftOf(board, card));
  const [draft, setDraft] = useState(opened);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const updateCard = useUpdateCard(board.id);
  const ruleProblems = ruleDraftProblems(opened.rule, draft.rule);

  async function save(): Promise<void> {
    const changes = cardChanges(opened, draft);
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
      className="flex min-h-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <DialogHeader>
        <DialogTitle>Edit card</DialogTitle>
      </DialogHeader>
      <div className="-mx-4 flex min-h-0 flex-col gap-4 overflow-y-auto px-4 py-1">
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
            rows={4}
            maxLength={MAX_DESCRIPTION_LENGTH}
            className="max-h-60 shrink-0"
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
        </div>
        <RuleFields
          board={board}
          card={card}
          draft={draft.rule}
          problems={ruleProblems}
          onChange={(rule) => setDraft({ ...draft, rule })}
        />
        {saveError !== undefined && (
          <p role="alert" className="text-destructive">
            Could not save the card. {saveError}
          </p>
        )}
      </div>
      <DialogFooter className="flex-row items-center justify-end">
        <DeleteCard board={board} card={card} onDeleting={onDone} />
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button
          type="submit"
          disabled={draft.title.trim() === "" || ruleProblems.length > 0 || updateCard.isPending}
        >
          {updateCard.isPending ? "Saving..." : "Save"}
        </Button>
      </DialogFooter>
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
    <div className="mr-auto">
      <ConfirmButton
        variant="destructive"
        label="Delete card"
        title={`Delete "${card.title}"?`}
        description={`${dependentsText(dependentCount(board, card.id))} This can't be undone.`}
        pending={deleteCard.isPending}
        onConfirm={() => void remove()}
      />
    </div>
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
