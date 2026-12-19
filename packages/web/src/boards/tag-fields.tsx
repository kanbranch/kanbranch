import { Combobox as ComboboxPrimitive } from "@base-ui/react";
import type { BoardDetail, Tag } from "@kanbranch/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { newTagName, withTag } from "@/tags/tags";
import { useCreateTag } from "@/tags/use-tag-edits";
import { ColorDot } from "./level-colors";

/** What the list offers to make a tag of what was typed, as the combobox keys it. */
const NEW_TAG = "new-tag:";

/**
 * The part of a card's form that gives it tags: chips for those it has, removed with their X or
 * Backspace, and a field that finds the workspace's other tags as it is typed in, or makes one of
 * what was typed. It sits in a row with the levels' fields, like one of them.
 */
export function TagFields({
  board,
  tagIds,
  onAdd,
  onRemove,
  className,
}: {
  board: BoardDetail;
  /** What the form has now, saved or not. */
  tagIds: readonly string[];
  onAdd: (tagId: string) => void;
  onRemove: (tagId: string) => void;
  className?: string;
}) {
  const inputId = useId();
  const anchor = useComboboxAnchor();
  const [typed, setTyped] = useState("");
  const createTag = useCreateTag(board.workspaceId);
  const queryClient = useQueryClient();
  const tagsById = new Map(board.tags.map((tag) => [tag.id, tag]));
  const chosen = tagIds.filter((id) => tagsById.has(id));
  const newName = newTagName(typed, board.tags);
  const items = [
    ...board.tags.map((tag) => tag.id),
    ...(newName === undefined ? [] : [`${NEW_TAG}${newName}`]),
  ];

  function labelOf(item: string): string {
    return item.startsWith(NEW_TAG)
      ? `Make tag "${item.slice(NEW_TAG.length)}"`
      : (tagsById.get(item)?.name ?? "");
  }

  async function make(name: string): Promise<void> {
    try {
      const tag = await createTag.mutateAsync({ name });
      // The chip shows the tag's name before the board is fetched again.
      queryClient.setQueryData(boardQuery(board.id).queryKey, (current) =>
        current === undefined ? current : withTag(current, tag),
      );
      onAdd(tag.id);
    } catch (error) {
      toast.error(`Could not make tag "${name}".`, { description: errorMessage(error) });
    }
  }

  function change(next: readonly string[]): void {
    if (next.length > chosen.length) {
      setTyped("");
    }
    for (const item of next) {
      if (item.startsWith(NEW_TAG)) {
        void make(item.slice(NEW_TAG.length));
      } else if (!tagIds.includes(item)) {
        onAdd(item);
      }
    }
    for (const tagId of tagIds) {
      if (!next.includes(tagId)) {
        onRemove(tagId);
      }
    }
  }

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={inputId}>Tags</Label>
      <Combobox
        multiple
        items={items}
        itemToStringLabel={labelOf}
        autoHighlight
        value={chosen}
        onValueChange={change}
        inputValue={typed}
        onInputValueChange={(value, { reason }) => {
          if (reason !== "item-press") {
            setTyped(value);
          }
        }}
      >
        <ComboboxChips ref={anchor}>
          <ComboboxValue>
            {(shown: string[]) =>
              shown.map((tagId) => {
                const tag = tagsById.get(tagId);
                return tag === undefined ? null : <TagChip key={tagId} tag={tag} />;
              })
            }
          </ComboboxValue>
          <ComboboxChipsInput
            id={inputId}
            placeholder={tagIds.length === 0 ? "Add tags..." : ""}
            disabled={createTag.isPending}
            onKeyDown={(event) => {
              // Enter picks a tag here. With none to pick, it would save the form.
              if (event.key === "Enter") {
                event.preventDefault();
              }
            }}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>
            {typed.trim() === "" ? "No tags yet: type one." : "No such tag."}
          </ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item}>
                <TagOption item={item} tag={tagsById.get(item)} label={labelOf(item)} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

function TagChip({ tag }: { tag: Tag }) {
  return (
    <ComboboxChip showRemove={false}>
      <ColorDot color={tag.color} className="size-2" />
      {tag.name}
      <ComboboxPrimitive.ChipRemove
        aria-label={`Remove tag ${tag.name}`}
        render={<Button variant="ghost" size="icon-xs" />}
        className="-ml-1 opacity-50 hover:opacity-100"
      >
        <XIcon className="pointer-events-none" />
      </ComboboxPrimitive.ChipRemove>
    </ComboboxChip>
  );
}

function TagOption({ item, tag, label }: { item: string; tag: Tag | undefined; label: string }) {
  if (tag === undefined) {
    return <span className={item.startsWith(NEW_TAG) ? "text-muted-foreground" : ""}>{label}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ColorDot color={tag.color} className="size-2" />
      <span className="truncate">{tag.name}</span>
    </span>
  );
}
