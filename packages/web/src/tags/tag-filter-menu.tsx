import type { Tag } from "@kanbranch/api-client";
import { CheckIcon, EyeOffIcon, TagIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ColorDot } from "@/boards/level-colors";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  isTagFiltering,
  NO_TAG_FILTER,
  type TagFilter,
  type TagFilterState,
  tagFilterLabel,
  tagFilterStateOf,
  tagsMatching,
  withTagFilterState,
} from "./tags";

/**
 * The button in a board's bar that filters its cards by their tags: pressing a tag keeps only
 * the cards with it, or with any of the tags pressed, and its eye hides the cards with it. A
 * field above them finds a tag by name, and Enter keeps the first one found. While it filters,
 * the button is pressed and shows how many tags the filter names.
 */
export function TagFilterMenu({
  tags,
  filter,
  onFilterChange,
}: {
  tags: readonly Tag[];
  filter: TagFilter;
  onFilterChange: (filter: TagFilter) => void;
}) {
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const filtering = isTagFiltering(filter);
  const label = tagFilterLabel(tags, filter);
  const found = tagsMatching(tags, typed);
  const choose = (tag: Tag, state: TagFilterState) =>
    onFilterChange(withTagFilterState(filter, tag.id, state));

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) {
          setTyped("");
        }
      }}
    >
      <PopoverTrigger
        aria-label={label}
        title={label}
        render={
          <Button
            variant="ghost"
            className={cn(
              PAGE_BAR_BUTTON,
              filtering ? "gap-1 bg-active px-2 text-foreground" : "size-8",
            )}
          />
        }
      >
        <TagIcon aria-hidden />
        {filtering && filter.kept.size + filter.hidden.size}
      </PopoverTrigger>
      <PopoverContent align="end" initialFocus={field} className="w-64 gap-1.5 p-1.5">
        {tags.length === 0 ? (
          <p className="px-1.5 py-1 text-muted-foreground">
            No tags yet. Tag cards in their window.
          </p>
        ) : (
          <>
            <Input
              ref={field}
              aria-label="Find a tag"
              placeholder="Find a tag..."
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                const [first] = found;
                if (event.key === "Enter" && first !== undefined) {
                  event.preventDefault();
                  const state = tagFilterStateOf(filter, first.id);
                  choose(first, state === "kept" ? "none" : "kept");
                }
              }}
              className="h-8"
            />
            {found.length === 0 ? (
              <p className="px-1.5 py-1 text-muted-foreground">No such tag.</p>
            ) : (
              <ul
                aria-label="Tags to filter by"
                className="scroll-fade-y flex max-h-64 flex-col overflow-y-auto"
              >
                {found.map((tag) => (
                  <TagFilterRow
                    key={tag.id}
                    tag={tag}
                    state={tagFilterStateOf(filter, tag.id)}
                    onChoose={(state) => choose(tag, state)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
        {filtering && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-start"
            onClick={() => onFilterChange(NO_TAG_FILTER)}
          >
            Show all cards
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

function TagFilterRow({
  tag,
  state,
  onChoose,
}: {
  tag: Tag;
  state: TagFilterState;
  onChoose: (state: TagFilterState) => void;
}) {
  const kept = state === "kept";
  const hidden = state === "hidden";
  return (
    <li className="flex items-center gap-0.5">
      <button
        type="button"
        aria-pressed={kept}
        onClick={() => onChoose(kept ? "none" : "kept")}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 aria-pressed:bg-active"
      >
        <ColorDot color={tag.color} className="size-2" />
        <span className={cn("truncate", hidden && "text-muted-foreground line-through")}>
          {tag.name}
        </span>
        {kept && <CheckIcon aria-hidden className="ml-auto size-4 shrink-0" />}
      </button>
      <IconButton
        variant="ghost"
        label={`Hide cards tagged ${tag.name}`}
        aria-pressed={hidden}
        onClick={() => onChoose(hidden ? "none" : "hidden")}
        className="size-8 text-muted-foreground aria-pressed:bg-active aria-pressed:text-foreground"
      >
        <EyeOffIcon aria-hidden />
      </IconButton>
    </li>
  );
}
