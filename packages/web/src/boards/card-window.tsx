import { ApiError, type BoardDetail, type Card, PROBLEM_TYPES } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { ConfirmButton, ConfirmDialog } from "@/components/confirm-button";
import type { WindowTokens } from "@/components/content-area";
import { FloatingWindow } from "@/components/floating-window";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useNarrowScreen } from "@/components/use-narrow-screen";
import { cardWindowOf, useAppWindows, useOpeningCount, useShownWindow } from "@/layout/app-windows";
import { tagIdsWith, withTagAdded, withTagRemoved } from "@/tags/tags";
import { authorshipText } from "./card-authors";
import {
  cardDraftOf,
  cardEdit,
  cardPlacement,
  dependentCount,
  keptRule,
  MAX_TITLE_LENGTH,
  shownColumnId,
  shownLevels,
  withCardEdited,
  withPrerequisiteAdded,
  withPrerequisiteRemoved,
} from "./card-edits";
import { closedColumns } from "./card-moves";
import { CardNumber } from "./card-number";
import { CardNumberLink, type LinkedCard } from "./card-number-link";
import { ColumnField } from "./column-field";
import { linkErrorMessage } from "./dependency-edits";
import { DescriptionField } from "./description-field";
import { LevelFields } from "./level-fields";
import { prerequisiteIdsWith } from "./prerequisite-edits";
import { PrerequisiteFields } from "./prerequisite-fields";
import { leftOutOf, ruleDraftProblems } from "./rule-draft";
import { RuleFields } from "./rule-fields";
import { motionAllowed } from "./show-card";
import { useShownBoardView } from "./shown-board-view";
import { TagFields } from "./tag-fields";
import { CardNotMoved, useDeleteCard, useSaveCard } from "./use-card-edits";
import { LOCKED_MOVE_TEXT, warnStillLocked } from "./use-move-card";

/** Without the bar's grip, which a long title would run into. */
const WINDOW_TOKENS: WindowTokens = { "--win-width": "600px", "--win-grip-opacity": "0" };

/**
 * The window that edits the title, description, column, levels, tags, prerequisites and unlock
 * rule of the card a board opens it on, or deletes it. Its form starts afresh each time it opens. It
 * closes by itself if the card disappears, e.g. deleted by someone else.
 */
export function CardWindow() {
  const windows = useAppWindows();
  const open = cardWindowOf(windows.open);
  const shown = useShownWindow(open);
  const opening = useOpeningCount(open);
  if (shown === undefined) {
    return null;
  }

  return (
    <BoardCardWindow
      key={opening}
      boardId={shown.boardId}
      cardId={shown.cardId}
      open={open !== undefined}
      onClose={windows.close}
    />
  );
}

function BoardCardWindow({
  boardId,
  cardId,
  open,
  onClose,
}: {
  boardId: string;
  cardId: string;
  open: boolean;
  onClose: () => void;
}) {
  const board = useQuery(boardQuery(boardId)).data;
  const card = board?.cards.find((candidate) => candidate.id === cardId);
  // Keeps the form in the window while it fades out, when there is no card anymore, on the board
  // as it was then: the form looks its card up there.
  const [shown, setShown] = useState(
    board === undefined || card === undefined ? undefined : { board, card },
  );
  if (
    board !== undefined &&
    card !== undefined &&
    (card !== shown?.card || board !== shown.board)
  ) {
    setShown({ board, card });
  }
  if (shown === undefined) {
    return null;
  }

  return (
    <CardEditor
      board={shown.board}
      card={shown.card}
      open={open && card !== undefined}
      onClose={onClose}
    />
  );
}

function CardEditor({
  board,
  card,
  open,
  onClose,
}: {
  board: BoardDetail;
  card: Card;
  open: boolean;
  onClose: () => void;
}) {
  const formId = useId();
  // What the form opened with, so saving sends only what was edited here and leaves alone what
  // others changed meanwhile.
  const [opened] = useState(() => cardDraftOf(board, card));
  const [openedRevision] = useState(card.revision);
  const [draft, setDraft] = useState(opened);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  // The card's revision when a save found it changed by someone else, to save over it anyway.
  const [conflict, setConflict] = useState<string | undefined>(undefined);
  const saveCard = useSaveCard(board.id);
  // The kanban moves cards between columns by dragging them; the tree has no columns to drag to,
  // and a phone shows one at a time.
  const inTree = useShownBoardView() === "tree";
  const narrow = useNarrowScreen();
  const choosesColumn = inTree || narrow;
  const windows = useAppWindows();
  const navigate = useNavigate();
  // A card a link in the description leads to, while the viewer is asked about unsaved changes.
  const [leaving, setLeaving] = useState<{ linked: LinkedCard; open: boolean }>();
  const ruleProblems = ruleDraftProblems(keptRule(opened, draft), draft.rule);
  const prerequisiteIds = useMemo(
    () => prerequisiteIdsWith(board, card.id, draft.prerequisites),
    [board, card.id, draft.prerequisites],
  );
  // Judged on the card as saving leaves it, since it saves before it moves.
  const closed = useMemo(() => {
    const edit = cardEdit(board, card.id, opened, draft);
    return closedColumns(edit === undefined ? board : withCardEdited(board, edit), card.id);
  }, [board, card.id, opened, draft]);

  /** Shows `linked` in this window's place, on its own board's page. */
  function showLinked(linked: LinkedCard): void {
    windows.show({ kind: "card", boardId: linked.boardId, cardId: linked.cardId });
    if (linked.boardId !== board.id) {
      void navigate({ to: "/boards/$boardId", params: { boardId: linked.boardId } });
    }
  }

  /** Follows a link to `linked`, after asking when that would leave unsaved changes. */
  function openLinked(linked: LinkedCard): void {
    if (linked.cardId === card.id) {
      return;
    }
    const unchanged =
      cardEdit(board, card.id, opened, draft) === undefined &&
      cardPlacement(board, card, opened, draft) === undefined;
    if (unchanged) {
      showLinked(linked);
    } else {
      setLeaving({ linked, open: true });
    }
  }

  /** @param revision The card's revision the save may replace. */
  async function save(revision: string): Promise<void> {
    const edit = cardEdit(board, card.id, opened, draft, revision);
    const placement = cardPlacement(board, card, opened, draft);
    const title = draft.title.trim();
    setSaveError(undefined);
    setConflict(undefined);
    try {
      if (edit !== undefined || placement !== undefined) {
        const { moved } = await saveCard.mutateAsync({ edit, placement });
        if (moved !== undefined && moved.warnings.length > 0) {
          warnStillLocked(title);
        }
      }
      onClose();
    } catch (error) {
      if (error instanceof CardNotMoved) {
        onClose();
        const column = board.columns.find(({ id }) => id === placement?.columnId);
        toast.error(`Saved "${title}", but could not move it to ${column?.name}.`, {
          description: moveFailureText(error.cause),
        });
      } else if (error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.cardChanged) {
        setConflict(error.problem.revision ?? card.revision);
      } else if (isLockedRefusal(error)) {
        setSaveError(LOCKED_MOVE_TEXT);
      } else {
        setSaveError(linkErrorMessage(board, error));
      }
    }
  }

  return (
    <FloatingWindow
      title={
        <CardTitle
          card={card}
          title={draft.title}
          onChange={(title) => setDraft((current) => ({ ...current, title }))}
        />
      }
      icon={<PencilIcon aria-hidden />}
      tokens={WINDOW_TOKENS}
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
      footer={
        <>
          <DeleteCard board={board} card={card} onDeleting={onClose} />
          <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
          <Button
            type="submit"
            form={formId}
            disabled={draft.title.trim() === "" || ruleProblems.length > 0 || saveCard.isPending}
          >
            {saveCard.isPending ? "Saving..." : "Save"}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        // A window made taller gives its room to the description.
        className="flex min-h-full flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save(openedRevision);
        }}
      >
        <DescriptionField
          id="card-description"
          value={draft.description}
          onChange={(description) => setDraft((current) => ({ ...current, description }))}
          cardNumber={(number, text) => (
            <CardNumberLink board={board} number={number} onOpen={openLinked}>
              {text}
            </CardNumberLink>
          )}
        />
        {/* The column, levels and tags share a row, tags taking more of it and the next line. */}
        <div className="flex flex-wrap gap-3 border-t pt-4">
          {choosesColumn && (
            <ColumnField
              board={board}
              columnId={shownColumnId(board, opened, draft, card)}
              closed={closed}
              onChange={(columnId) => setDraft((current) => ({ ...current, columnId }))}
              className="flex-1 basis-32"
            />
          )}
          <LevelFields
            board={board}
            levels={shownLevels(opened, draft, card)}
            onChange={(kind, levelId) =>
              setDraft((current) => ({
                ...current,
                levels: { ...current.levels, [kind]: levelId },
              }))
            }
            fieldClassName="flex-1 basis-32"
          />
          <TagFields
            board={board}
            tagIds={tagIdsWith(board, card, draft.tags)}
            onAdd={(tagId) =>
              setDraft((current) => ({ ...current, tags: withTagAdded(current.tags, tagId) }))
            }
            onRemove={(tagId) =>
              setDraft((current) => ({ ...current, tags: withTagRemoved(current.tags, tagId) }))
            }
            className="flex-2 basis-56"
          />
        </div>
        <PrerequisiteFields
          board={board}
          card={card}
          prerequisiteIds={prerequisiteIds}
          leftOut={leftOutOf(draft.rule, prerequisiteIds)}
          onAdd={(cardId) => setDraft(withPrerequisiteAdded(draft, cardId))}
          onRemove={(cardId) => setDraft(withPrerequisiteRemoved(draft, cardId))}
        />
        <RuleFields
          board={board}
          card={card}
          prerequisiteIds={prerequisiteIds}
          draft={draft.rule}
          problems={ruleProblems}
          onChange={(rule) => setDraft({ ...draft, rule })}
        />
        <p className="text-muted-foreground text-xs">{authorshipText(board, card, new Date())}</p>
        {saveError !== undefined && (
          <p ref={showAlert} role="alert" className="text-destructive">
            Could not save the card. {saveError}
          </p>
        )}
        {conflict !== undefined && (
          <div
            ref={showAlert}
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-destructive">
              Someone else changed this card's title, description or rule since you opened it.
              Saving anyway replaces what they changed with what you changed here.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={saveCard.isPending}
              onClick={() => void save(conflict)}
            >
              Save anyway
            </Button>
          </div>
        )}
      </form>
      {leaving !== undefined && (
        <ConfirmDialog
          open={leaving.open}
          onOpenChange={(open) => setLeaving({ ...leaving, open })}
          title="Discard your changes?"
          description={`Your changes to #${card.number} are not saved. Opening #${leaving.linked.number} leaves them.`}
          confirmLabel="Discard changes"
          onConfirm={() => showLinked(leaving.linked)}
        />
      )}
    </FloatingWindow>
  );
}

/** Whether `error` is the API refusing to move a locked card forward. */
function isLockedRefusal(error: unknown): boolean {
  return error instanceof ApiError && error.problem?.type === PROBLEM_TYPES.cardLocked;
}

/** Why a move failed, in words. */
function moveFailureText(error: unknown): string {
  return isLockedRefusal(error) ? LOCKED_MOVE_TEXT : errorMessage(error);
}

/** Scrolls the form, as little as it needs, to show why a save failed below its fields. */
function showAlert(alert: HTMLElement | null): void {
  alert?.scrollIntoView({ block: "nearest", behavior: motionAllowed() ? "smooth" : "instant" });
}

/**
 * The card's number and title, in the window's bar. Pressing the title turns it into a field,
 * whose change the form saves with the rest. Enter or leaving the field keeps it, Escape puts the
 * title back, and so does leaving it blank.
 */
function CardTitle({
  card,
  title,
  onChange,
}: {
  card: Card;
  title: string;
  onChange: (title: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  // The title as it was when the field opened, until it closes.
  const before = useRef<string | undefined>(undefined);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  function edit(): void {
    before.current = title;
    flushSync(() => setEditing(true));
    field.current?.focus();
    field.current?.select();
  }

  function finish({ revert, refocus }: { revert: boolean; refocus: boolean }): void {
    const original = before.current;
    if (original === undefined) {
      return;
    }
    before.current = undefined;
    if (revert || title.trim() === "") {
      onChange(original);
    }
    if (refocus) {
      flushSync(() => setEditing(false));
      button.current?.focus();
    } else {
      setEditing(false);
    }
  }

  return (
    // Room for the field's ring, which the bar's title would cut off.
    <span className="flex min-w-0 items-center gap-1.5 py-1 pr-1">
      <CardNumber card={card} className="shrink-0" />
      {editing ? (
        <Input
          ref={field}
          aria-label="Title"
          required
          maxLength={MAX_TITLE_LENGTH}
          value={title}
          className="h-7 flex-1 cursor-text select-text md:text-[13px]"
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => finish({ revert: false, refocus: false })}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === "Escape") {
              // Only the field closes, not the window.
              event.preventDefault();
              event.stopPropagation();
              finish({ revert: event.key === "Escape", refocus: true });
            }
          }}
        />
      ) : (
        <button
          ref={button}
          type="button"
          title="Change the title"
          className="-mx-1 min-w-0 cursor-text truncate rounded-sm px-1 py-0.5 outline-none hover:bg-accent focus-visible:bg-accent"
          onClick={edit}
        >
          {title}
        </button>
      )}
    </span>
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
