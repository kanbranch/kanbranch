import type { BoardDetail } from "@kanbranch/api-client";
import { LOCK_POLICIES } from "@kanbranch/core";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmButton } from "@/components/confirm-button";
import { MAX_NAME_LENGTH } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { choiceOf } from "@/lib/choice";
import { type BoardSettings, boardChanges, LOCK_POLICY_TEXT } from "./board-settings";
import { useDeleteBoard, useUpdateBoard } from "./use-board-edits";

/** Side panel with a board's name and lock policy, and a way to delete the board. */
export function BoardSettingsSheet({
  board,
  open,
  onClose,
}: {
  board: BoardDetail;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      <SheetContent className="w-full sm:max-w-md">
        {open && <SettingsForm board={board} onSaved={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function SettingsForm({ board, onSaved }: { board: BoardDetail; onSaved: () => void }) {
  const [draft, setDraft] = useState<BoardSettings>({
    name: board.name,
    lockPolicy: board.lockPolicy,
  });
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const updateBoard = useUpdateBoard(board.id, board.workspaceId);
  const changes = boardChanges(board, draft);

  async function save(): Promise<void> {
    if (changes === undefined) {
      onSaved();
      return;
    }
    setSaveError(undefined);
    try {
      await updateBoard.mutateAsync(changes);
      onSaved();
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
        <SheetTitle>Board settings</SheetTitle>
        <SheetDescription>{board.name}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="board-name">Name</Label>
          <Input
            id="board-name"
            required
            maxLength={MAX_NAME_LENGTH}
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">Moving locked cards</legend>
          <RadioGroup
            value={draft.lockPolicy}
            onValueChange={(value) =>
              setDraft({ ...draft, lockPolicy: choiceOf(String(value), LOCK_POLICIES) })
            }
          >
            {LOCK_POLICIES.map((policy) => (
              <Label key={policy} className="items-start font-normal">
                <RadioGroupItem value={policy} className="mt-0.5" />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{LOCK_POLICY_TEXT[policy].label}</span>
                  <span className="text-muted-foreground">{LOCK_POLICY_TEXT[policy].detail}</span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        </fieldset>
        {saveError !== undefined && (
          <p role="alert" className="text-destructive">
            Could not save the settings. {saveError}
          </p>
        )}
        <DeleteBoard board={board} />
      </div>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button type="button" variant="outline" />}>Cancel</SheetClose>
        <Button type="submit" disabled={draft.name.trim() === "" || updateBoard.isPending}>
          {updateBoard.isPending ? "Saving..." : "Save"}
        </Button>
      </SheetFooter>
    </form>
  );
}

function DeleteBoard({ board }: { board: BoardDetail }) {
  const deleteBoard = useDeleteBoard(board.id, board.workspaceId);
  const cardCount = board.cards.length === 1 ? "1 card" : `${board.cards.length} cards`;

  async function remove(): Promise<void> {
    try {
      await deleteBoard.mutateAsync();
      toast.success(`Deleted ${board.name}.`);
    } catch (error) {
      toast.error(`Could not delete ${board.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <section
      aria-labelledby="delete-board"
      className="flex flex-col items-start gap-2 border-t pt-4"
    >
      <h3 id="delete-board" className="font-medium">
        Delete this board
      </h3>
      <p className="text-muted-foreground">
        Its columns and {cardCount} go with it, with their links and unlock rules.
      </p>
      <ConfirmButton
        variant="destructive"
        label="Delete board"
        title={`Delete ${board.name}?`}
        description={`Its columns and ${cardCount} go with it. This can't be undone.`}
        pending={deleteBoard.isPending}
        onConfirm={() => void remove()}
      />
    </section>
  );
}
