import { ApiError, type BoardDetail, type Card, type Column } from "@kanbranch/api-client";
import { COLUMN_CATEGORIES } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, ArrowRightIcon, PlusIcon, Settings2Icon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { ChoiceRadios } from "@/components/choice-radios";
import { ConfirmButton } from "@/components/confirm-button";
import type { WindowTokens } from "@/components/content-area";
import { FloatingWindow } from "@/components/floating-window";
import { MAX_NAME_LENGTH } from "@/components/name-form";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  columnWindowOf,
  useAppWindows,
  useOpeningCount,
  useShownWindow,
} from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { titleOf } from "./board-lanes";
import {
  CATEGORY_TEXT,
  type ColumnPlacement,
  type ColumnSettings,
  categoryVerdict,
  columnChanges,
  defaultBeforeId,
  lockedCardsNote,
  neighborPlacement,
  titlesText,
} from "./column-edits";
import {
  useCreateColumn,
  useDeleteColumn,
  useMoveColumn,
  useUpdateColumn,
} from "./use-column-edits";

/** Wide enough for the categories' explanations. */
const WINDOW_TOKENS: WindowTokens = { "--win-width": "480px" };

/**
 * The window that adds a column to a board, or renames, recategorizes, moves or deletes one. A
 * new category that moves locked cards forward follows the board's lock policy, as the API does.
 * Its form starts afresh each time it opens, and it closes by itself if its column disappears,
 * e.g. deleted by someone else.
 */
export function ColumnWindow() {
  const windows = useAppWindows();
  const open = columnWindowOf(windows.open);
  const shown = useShownWindow(open);
  const opening = useOpeningCount(open);
  if (shown === undefined) {
    return null;
  }

  return (
    <BoardColumnWindow
      key={opening}
      boardId={shown.boardId}
      columnId={shown.columnId}
      open={open !== undefined}
      onClose={windows.close}
    />
  );
}

function BoardColumnWindow({
  boardId,
  columnId,
  open,
  onClose,
}: {
  boardId: string;
  columnId: string | undefined;
  open: boolean;
  onClose: () => void;
}) {
  const board = useQuery(boardQuery(boardId)).data;
  const column = board?.columns.find((candidate) => candidate.id === columnId);
  const exists = board !== undefined && (columnId === undefined || column !== undefined);
  // Keeps the form in the window while it fades out, when its column is gone, on the board as
  // it was then: the form looks its column up there.
  const [shown, setShown] = useState(exists ? { board, column } : undefined);
  if (exists && (board !== shown?.board || column !== shown.column)) {
    setShown({ board, column });
  }
  if (shown === undefined) {
    return null;
  }

  return (
    <ColumnForm board={shown.board} column={shown.column} open={open && exists} onDone={onClose} />
  );
}

function ColumnForm({
  board,
  column,
  open,
  onDone,
}: {
  board: BoardDetail;
  /** Undefined for a new column. */
  column: Column | undefined;
  open: boolean;
  onDone: () => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState<ColumnSettings>({
    name: column?.name ?? "",
    category: column?.category ?? "active",
  });
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const createColumn = useCreateColumn(board.id);
  const updateColumn = useUpdateColumn(board.id);
  const pending = createColumn.isPending || updateColumn.isPending;
  const verdict =
    column === undefined ? undefined : categoryVerdict(board, column.id, draft.category);
  const lockNote =
    verdict === undefined
      ? undefined
      : lockedCardsNote(
          verdict.lockedCards.map((card) => card.title),
          verdict.verdict,
        );
  const blocked = verdict?.verdict === "blocked";

  async function save(): Promise<void> {
    setSaveError(undefined);
    try {
      if (column === undefined) {
        await createColumn.mutateAsync({
          name: draft.name.trim(),
          category: draft.category,
          beforeId: defaultBeforeId(board, draft.category),
        });
      } else {
        const changes = columnChanges(column, draft);
        if (changes !== undefined) {
          const updated = await updateColumn.mutateAsync({ columnId: column.id, changes });
          if (updated.warnings.length > 0) {
            warnStillLocked(verdict?.lockedCards ?? []);
          }
        }
      }
      onDone();
    } catch (error) {
      setSaveError(saveErrorText(board, error));
    }
  }

  return (
    <FloatingWindow
      title={column === undefined ? "New column" : "Column settings"}
      icon={column === undefined ? <PlusIcon aria-hidden /> : <Settings2Icon aria-hidden />}
      tokens={WINDOW_TOKENS}
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onDone();
        }
      }}
      footer={
        <>
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button
            type="submit"
            form={formId}
            disabled={draft.name.trim() === "" || pending || blocked}
          >
            {saveLabel(column === undefined, pending)}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${formId}-name`}>Name</Label>
          <Input
            id={`${formId}-name`}
            required
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Review"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">Category</legend>
          <p className="mb-1 text-muted-foreground">
            Unlock rules go by a card's category, whatever its column is called.
          </p>
          <ChoiceRadios
            choices={COLUMN_CATEGORIES}
            text={CATEGORY_TEXT}
            value={draft.category}
            onChange={(category) => setDraft({ ...draft, category })}
          />
          {lockNote !== undefined && (
            <p className={cn("mt-1", blocked ? "text-destructive" : "text-muted-foreground")}>
              {lockNote}
            </p>
          )}
        </fieldset>
        {saveError !== undefined && (
          <p role="alert" className="text-destructive">
            Could not save the column. {saveError}
          </p>
        )}
      </form>
      {column !== undefined && (
        <div className="mt-6 flex flex-col gap-6">
          <MoveColumn board={board} column={column} />
          <DeleteColumn board={board} column={column} onDeleting={onDone} />
        </div>
      )}
    </FloatingWindow>
  );
}

/** Why a save failed, with locked cards named by title when the lock policy refused it. */
function saveErrorText(board: BoardDetail, error: unknown): string {
  const lockedIds = error instanceof ApiError ? error.problem?.lockedCards : undefined;
  const note =
    lockedIds === undefined
      ? undefined
      : lockedCardsNote(
          lockedIds.map((id) => titleOf(board, id)),
          "blocked",
        );
  return note ?? errorMessage(error);
}

function warnStillLocked(cards: readonly Card[]): void {
  const titles = cards.map((card) => card.title);
  const subject =
    titles.length === 0
      ? "Some cards are"
      : `${titlesText(titles)} ${titles.length === 1 ? "is" : "are"}`;
  toast.warning(`${subject} still locked.`, {
    description: "This board lets locked cards move forward anyway.",
  });
}

function saveLabel(adding: boolean, pending: boolean): string {
  if (adding) {
    return pending ? "Adding..." : "Add column";
  }
  return pending ? "Saving..." : "Save";
}

function MoveColumn({ board, column }: { board: BoardDetail; column: Column }) {
  const moveColumn = useMoveColumn(board.id);
  const left = neighborPlacement(board, column.id, "left");
  const right = neighborPlacement(board, column.id, "right");

  async function move(placement: ColumnPlacement | undefined): Promise<void> {
    if (placement === undefined) {
      return;
    }
    try {
      await moveColumn.mutateAsync(placement);
    } catch (error) {
      toast.error(`Could not move ${column.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <section
      aria-labelledby="move-column"
      className="flex flex-col items-start gap-2 border-t pt-4"
    >
      <h3 id="move-column" className="font-medium">
        Position
      </h3>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={left === undefined || moveColumn.isPending}
          onClick={() => void move(left)}
        >
          <ArrowLeftIcon data-icon="inline-start" aria-hidden />
          Move left
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={right === undefined || moveColumn.isPending}
          onClick={() => void move(right)}
        >
          Move right
          <ArrowRightIcon data-icon="inline-end" aria-hidden />
        </Button>
      </div>
    </section>
  );
}

function DeleteColumn({
  board,
  column,
  onDeleting,
}: {
  board: BoardDetail;
  column: Column;
  /** Called as the delete starts; the column leaves the board at once. */
  onDeleting: () => void;
}) {
  const deleteColumn = useDeleteColumn(board.id);
  const cardCount = board.cards.filter((card) => card.columnId === column.id).length;

  async function remove(): Promise<void> {
    onDeleting();
    try {
      await deleteColumn.mutateAsync(column.id);
      toast.success(`Deleted ${column.name}.`);
    } catch (error) {
      toast.error(`Could not delete ${column.name}.`, { description: errorMessage(error) });
    }
  }

  return (
    <section
      aria-labelledby="delete-column"
      className="flex flex-col items-start gap-2 border-t pt-4"
    >
      <h3 id="delete-column" className="font-medium">
        Delete this column
      </h3>
      {cardCount > 0 ? (
        <p className="text-muted-foreground">
          {cardCount === 1
            ? "It holds 1 card. Move or delete it first."
            : `It holds ${cardCount} cards. Move or delete them first.`}
        </p>
      ) : (
        <ConfirmButton
          variant="destructive"
          label="Delete column"
          title={`Delete ${column.name}?`}
          description="It holds no cards. This can't be undone."
          pending={deleteColumn.isPending}
          onConfirm={() => void remove()}
        />
      )}
    </section>
  );
}
