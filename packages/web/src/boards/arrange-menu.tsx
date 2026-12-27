import type { BoardDetail, SavedTree, TreeGroup } from "@kanbranch/api-client";
import { NetworkIcon, PencilIcon, XIcon } from "lucide-react";
import { type ReactNode, type Ref, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { ConfirmDialog } from "@/components/confirm-button";
import { MenuChoices, VIEWS, type View } from "@/components/list-controls";
import { SORT_ORDER_LABELS, SORT_ORDERS } from "@/components/list-order";
import { NameDialog } from "@/components/name-dialog";
import { NameField } from "@/components/name-field";
import { PAGE_BAR_BUTTON } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isAsSaved, type OwnTree } from "./own-tree";
import {
  ARRANGEMENT_LABELS,
  AUTOMATIC_ARRANGEMENTS,
  arrangementFromStorage,
  arrangementName,
  arrangementText,
  orderOf,
  TREE_ORDER_KEYS,
  TREE_ORDER_LABELS,
  type TreeArrangement,
  viewOf,
  withOrder,
  withView,
} from "./tree-arrangement";
import type { TreeLayout } from "./tree-shape";
import { placesOf, spotsShown } from "./tree-spots";
import { useSavedTreeWrites } from "./use-saved-trees";
import type { TreeEdits } from "./use-tree-edits";

const VIEW_LABELS: Readonly<Record<View, string>> = { grid: "Grid", list: "List" };
/** Between the menu's columns, or on phones, where they are one under the other, between rows. */
const COLUMN_DIVIDER = "md:mx-1 md:-my-1 md:h-auto md:w-px";
/** An item that looks like a button, sharing its row with others. */
const MENU_BUTTON = "flex-1 justify-center whitespace-nowrap border border-border";
/** Short enough to read in the menu. */
const MAX_SAVED_NAME_LENGTH = 60;

/** What the menu asks before it does something. */
type Question = "save" | "replace" | "delete" | "arrange";

export interface ArrangeMenuProps {
  board: BoardDetail;
  layout: TreeLayout;
  arrangement: TreeArrangement;
  onArrangementChange: (arrangement: TreeArrangement) => void;
  ownTree: OwnTree;
  /** The groups the tree shows, which are its lanes in an automatic arrangement. */
  shownGroups: readonly TreeGroup[];
  onOwnTreeChange: (ownTree: OwnTree) => void;
  savedTrees: readonly SavedTree[];
  edits: TreeEdits;
}

/**
 * The menu that arranges the tree for the viewer, in three columns: by its links or in lanes, then
 * what orders the cards of each column of links, and which way, over whether the cards without
 * links go in a grid or a list. The automatic arrangements, which
 * show it pressed, share these. None is chosen once the viewer changes the tree by hand.
 *
 * Below them are the arrangements the viewer saved under a name. Opening one puts the cards and
 * groups where it has them; from then on the tree is the viewer's to change, and the menu saves
 * the changes to it or takes them back. What the tree shows can always be saved under a new name,
 * an automatic arrangement too, which makes it the viewer's own. A group can be added to any arrangement, which makes it their own.
 */
export function ArrangeMenu({
  board,
  layout,
  arrangement,
  onArrangementChange,
  ownTree,
  shownGroups,
  onOwnTreeChange,
  savedTrees,
  edits,
}: ArrangeMenuProps) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState<Question>();
  // What the dialogs are about stays while they close.
  const [asked, setAsked] = useState<SavedTree>();
  const nameTaken = useRef("");
  const [arrangingAs, setArrangingAs] = useState<TreeArrangement>(arrangement);
  // The saved arrangement whose name is a field now.
  const [renamingId, setRenamingId] = useState<string>();
  const writes = useSavedTreeWrites(board.id);
  const order = orderOf(arrangement);
  const isCustom = arrangement.kind === "custom";
  const current = isCustom ? savedTrees.find(({ id }) => id === ownTree.savedId) : undefined;
  const isChanged = current !== undefined && !isAsSaved(board, ownTree.groups, current);
  const text = current === undefined ? arrangementText(arrangement) : current.name;
  const label = `Arrange cards: ${text}${isChanged ? " (changed)" : ""}`;

  function ask(next: Question, about?: SavedTree): void {
    setAsked(about);
    setQuestion(next);
  }

  /** Shows an automatic arrangement, asking first when that loses changes not saved. */
  function arrangeAs(next: TreeArrangement): void {
    if (edits.isUnsaved()) {
      setOpen(false);
      setArrangingAs(next);
      setQuestion("arrange");
    } else {
      onArrangementChange(next);
    }
  }

  async function attempt(what: string, act: () => Promise<unknown>): Promise<void> {
    try {
      await act();
    } catch (error) {
      toast.error(`Could not ${what}.`, { description: errorMessage(error) });
    }
  }

  function openSaved(saved: SavedTree, sure = false): void {
    setOpen(false);
    void attempt(`open ${saved.name}`, () => edits.open(saved, sure));
  }

  /**
   * What saving keeps: every card where it shows, and in the viewer's own arrangement, those the
   * tree leaves out where they were.
   */
  function snapshot() {
    if (!isCustom) {
      return { spots: spotsShown(board, layout), groups: shownGroups };
    }
    const placed = board.cards.flatMap(({ id, treeSpot }) =>
      treeSpot === null ? [] : [[id, treeSpot] as const],
    );
    return {
      spots: { ...Object.fromEntries(placed), ...spotsShown(board, layout) },
      groups: ownTree.groups,
    };
  }

  /** Gives the cards the tree placed itself the places saved with them, as the viewer's own. */
  async function keepShown(): Promise<void> {
    if (placesOf(board.cards).length < board.cards.length) {
      await edits.edit({ action: "keeping the cards' places in the tree" });
    }
  }

  /** Saves what shows as `name`, or asks first whether to replace the arrangement of that name. */
  async function saveAs(name: string): Promise<void> {
    const sameName = savedTrees.find((saved) => saved.name.toLowerCase() === name.toLowerCase());
    if (sameName === undefined) {
      await continueAs(await writes.create.mutateAsync({ name, ...snapshot() }));
    } else {
      nameTaken.current = name;
      ask("replace", sameName);
    }
  }

  async function replace({ id, name }: SavedTree): Promise<void> {
    await attempt(`replace ${name}`, async () => {
      const changes = { name: nameTaken.current, ...snapshot() };
      await continueAs(await writes.update.mutateAsync({ savedTreeId: id, ...changes }));
    });
  }

  /** Makes the tree the viewer's own, opened from `saved`, which was saved as it shows. */
  async function continueAs(saved: SavedTree): Promise<void> {
    if (!isCustom) {
      await attempt("open the saved arrangement", () =>
        edits.edit({ action: "making the arrangement your own", savedId: saved.id }),
      );
      return;
    }
    onOwnTreeChange({ groups: ownTree.groups, savedId: saved.id });
    await attempt("keep the cards' places", keepShown);
  }

  async function saveChanges({ id, name }: SavedTree): Promise<void> {
    await attempt(`save ${name}`, async () => {
      await writes.update.mutateAsync({ savedTreeId: id, ...snapshot() });
      await keepShown();
    });
  }

  return (
    <>
      <DropdownMenu
        open={open}
        onOpenChange={(next) => {
          // The question whether to delete one shows over the menu, which stays for the others.
          if (question === "delete") {
            return;
          }
          setOpen(next);
          setRenamingId(undefined);
        }}
        // Pointing at an item focuses it, which would end the renaming.
        highlightItemOnHover={renamingId === undefined}
      >
        <DropdownMenuTrigger
          aria-label={label}
          title={label}
          render={
            <Button
              variant="ghost"
              className={cn(
                PAGE_BAR_BUTTON,
                "size-8",
                arrangement.kind !== "custom" && "bg-active text-foreground",
              )}
            />
          }
        >
          <NetworkIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-auto min-w-44">
          <div className="flex max-md:flex-col">
            <MenuChoices
              title="Arrange by"
              options={AUTOMATIC_ARRANGEMENTS.map(arrangementName)}
              labels={ARRANGEMENT_LABELS}
              value={isCustom ? null : arrangementName(arrangement)}
              onValueChange={(name) =>
                arrangeAs(
                  withView(withOrder(arrangementFromStorage(name), order), viewOf(arrangement)),
                )
              }
            />
            <DropdownMenuSeparator className={COLUMN_DIVIDER} />
            <MenuChoices
              title="Order by"
              options={TREE_ORDER_KEYS}
              labels={TREE_ORDER_LABELS}
              value={isCustom ? null : order.key}
              onValueChange={(key) =>
                onArrangementChange(withOrder(arrangement, { ...order, key }))
              }
              disabled={isCustom}
            />
            <DropdownMenuSeparator className={COLUMN_DIVIDER} />
            <div>
              <MenuChoices
                title="Order"
                options={SORT_ORDERS}
                labels={SORT_ORDER_LABELS}
                value={isCustom ? null : order.order}
                onValueChange={(way) =>
                  onArrangementChange(withOrder(arrangement, { ...order, order: way }))
                }
                disabled={order.key === "links"}
              />
              <DropdownMenuSeparator />
              <MenuChoices
                title="Layout as"
                options={VIEWS}
                labels={VIEW_LABELS}
                value={isCustom ? null : viewOf(arrangement)}
                onValueChange={(view) => onArrangementChange(withView(arrangement, view))}
                disabled={isCustom}
              />
            </div>
          </div>
          <DropdownMenuSeparator />
          <SavedChoices
            savedTrees={savedTrees}
            current={current}
            isChanged={isChanged}
            onOpen={openSaved}
            renamingId={renamingId}
            onRenamingChange={setRenamingId}
            onRename={({ id, name }, newName) =>
              void attempt(`rename ${name}`, () =>
                writes.update.mutateAsync({ savedTreeId: id, name: newName }),
              )
            }
            onDelete={(saved) => ask("delete", saved)}
          />
          <div className="flex gap-1 p-1">
            {current !== undefined && isChanged && (
              <>
                <DropdownMenuItem
                  aria-label="Save changes"
                  title={`Save the changes to ${current.name}`}
                  className={MENU_BUTTON}
                  onClick={() => void saveChanges(current)}
                >
                  Save
                </DropdownMenuItem>
                <DropdownMenuItem
                  aria-label="Discard changes"
                  title={`Go back to ${current.name} as it was saved`}
                  className={MENU_BUTTON}
                  onClick={() => openSaved(current, true)}
                >
                  Discard
                </DropdownMenuItem>
              </>
            )}
            <DropdownMenuItem className={MENU_BUTTON} onClick={() => ask("save")}>
              Save as...
            </DropdownMenuItem>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <NameDialog
        open={question === "save"}
        onOpenChange={(next) =>
          // Submitting a name that is taken goes on to another question instead.
          setQuestion((now) => (next ? "save" : now === "save" ? undefined : now))
        }
        title="Save this arrangement"
        maxLength={MAX_SAVED_NAME_LENGTH}
        submitLabel="Save"
        onSubmit={saveAs}
      />
      <ConfirmDialog
        open={question === "arrange"}
        onOpenChange={(next) => setQuestion(next ? "arrange" : undefined)}
        title={`Arrange by ${ARRANGEMENT_LABELS[arrangementName(arrangingAs)].toLowerCase()}?`}
        description="Your current arrangement has unsaved changes."
        confirmLabel="Arrange"
        onConfirm={() => onArrangementChange(arrangingAs)}
      />
      {asked !== undefined && (
        <>
          <ConfirmDialog
            open={question === "replace"}
            onOpenChange={(next) => setQuestion(next ? "replace" : undefined)}
            title={`Replace ${asked.name}?`}
            description="There is already a saved arrangement with this name."
            confirmLabel="Replace"
            onConfirm={() => void replace(asked)}
          />
          <ConfirmDialog
            open={question === "delete"}
            onOpenChange={(next) => setQuestion(next ? "delete" : undefined)}
            title={`Delete ${asked.name}?`}
            description="The cards and groups stay where they are now."
            confirmLabel="Delete"
            onConfirm={() =>
              void attempt(`delete ${asked.name}`, () => writes.remove.mutateAsync(asked.id))
            }
          />
        </>
      )}
    </>
  );
}

/**
 * The saved arrangements, the one the tree was opened from chosen. Each has buttons beside it
 * that rename it in place and delete it, shown when it is pointed at or reached by the keyboard.
 */
function SavedChoices({
  savedTrees,
  current,
  isChanged,
  onOpen,
  renamingId,
  onRenamingChange,
  onRename,
  onDelete,
}: {
  savedTrees: readonly SavedTree[];
  current: SavedTree | undefined;
  /** Whether the tree changed since `current` was opened. */
  isChanged: boolean;
  onOpen: (saved: SavedTree) => void;
  /** The one whose name is a field now. */
  renamingId: string | undefined;
  onRenamingChange: (savedId: string | undefined) => void;
  onRename: (saved: SavedTree, name: string) => void;
  onDelete: (saved: SavedTree) => void;
}) {
  const renameButtons = useRef(new Map<string, HTMLDivElement>());

  function finishRenaming(saved: SavedTree, newName: string | undefined, byKey: boolean): void {
    flushSync(() => onRenamingChange(undefined));
    if (byKey) {
      renameButtons.current.get(saved.id)?.focus();
    }
    if (newName !== undefined) {
      onRename(saved, newName);
    }
  }

  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>Saved arrangements</DropdownMenuLabel>
      {savedTrees.length === 0 && (
        <p className="px-1.5 py-1 text-muted-foreground text-sm">None yet</p>
      )}
      <DropdownMenuRadioGroup
        value={current?.id ?? ""}
        onValueChange={(chosen: string) => {
          const saved = savedTrees.find(({ id }) => id === chosen);
          if (saved !== undefined) {
            onOpen(saved);
          }
        }}
      >
        {savedTrees.map((saved) =>
          saved.id === renamingId ? (
            <NameField
              key={saved.id}
              label="Arrangement name"
              name={saved.name}
              maxLength={MAX_SAVED_NAME_LENGTH}
              className="my-0.5 h-6 w-full"
              onDone={(newName, byKey) => finishRenaming(saved, newName, byKey)}
            />
          ) : (
            <div key={saved.id} className="group/saved flex items-center">
              <DropdownMenuRadioItem value={saved.id} className="min-w-0 flex-1">
                {saved.name}
                {saved.id === current?.id && isChanged && (
                  <span title="Changed since it was saved" className="flex items-center">
                    <span aria-hidden className="size-2 rounded-full bg-foreground" />
                    <span className="sr-only">(changed)</span>
                  </span>
                )}
              </DropdownMenuRadioItem>
              <SavedAction
                ref={(button) => {
                  if (button !== null) {
                    renameButtons.current.set(saved.id, button);
                  }
                }}
                action="Rename"
                name={saved.name}
                onClick={() => onRenamingChange(saved.id)}
              >
                <PencilIcon aria-hidden />
              </SavedAction>
              <SavedAction
                action="Delete"
                name={saved.name}
                variant="destructive"
                onClick={() => onDelete(saved)}
              >
                <XIcon aria-hidden />
              </SavedAction>
            </div>
          ),
        )}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** A button, an icon, that does `action` to the saved arrangement `name` it is beside. */
function SavedAction({
  action,
  name,
  variant,
  onClick,
  ref,
  children,
}: {
  action: string;
  name: string;
  variant?: "destructive";
  onClick: () => void;
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <DropdownMenuItem
      aria-label={`${action} arrangement ${name}`}
      title={`${action} arrangement`}
      variant={variant}
      closeOnClick={false}
      ref={ref}
      className="opacity-0 focus:opacity-100 group-hover/saved:opacity-100 pointer-coarse:opacity-100"
      onClick={onClick}
    >
      {children}
    </DropdownMenuItem>
  );
}
