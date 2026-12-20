import type { Tag } from "@kanbranch/api-client";
import { CheckIcon, EyeOffIcon, TagIcon } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ColorDot } from "@/boards/level-colors";
import { FIELD_SURFACE, GROWING_INPUT } from "@/components/control-surface";
import { IconButton } from "@/components/icon-button";
import { PAGE_BAR_BUTTON } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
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

/** The buttons that keep a tag, which the arrow keys go through. */
const TAG_CHOICES = "[data-tag-choice]";

/**
 * The button in a board's bar that filters its cards by their tags. Pressed, it grows into a
 * field there that finds tags by name, with the tags right below it: pressing one keeps only
 * the cards with it, or with any of the tags pressed, and its eye hides the cards with it. Enter
 * keeps the first tag found, and Tab or the arrow keys go down the tags. Escape or Tab past them
 * turn it back into the button, and so does a press or the focus elsewhere. While it filters,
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
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const refocusButton = useRef(false);
  const filtering = isTagFiltering(filter);
  const label = tagFilterLabel(tags, filter);
  const found = tagsMatching(tags, typed);
  const choose = (tag: Tag, state: TagFilterState) =>
    onFilterChange(withTagFilterState(filter, tag.id, state));

  useEffect(() => {
    if (open) {
      input.current?.focus();
    } else if (refocusButton.current) {
      refocusButton.current = false;
      button.current?.focus();
    }
  }, [open]);

  /** Turns it back into the button, which takes the focus back with `refocus`, as after Escape. */
  function close({ refocus }: { refocus: boolean }): void {
    refocusButton.current = refocus;
    setOpen(false);
    setTyped("");
  }

  /** Whether `target`, where a press or the focus went, is the field or its tags. */
  function isInside(target: EventTarget | null): boolean {
    return (
      target instanceof Node &&
      (field.current?.contains(target) === true || list.current?.contains(target) === true)
    );
  }

  if (!open) {
    return (
      <Button
        ref={button}
        aria-label={label}
        title={label}
        variant="ghost"
        className={cn(
          PAGE_BAR_BUTTON,
          filtering ? "gap-1 bg-active px-2 text-foreground" : "size-8",
        )}
        onClick={() => setOpen(true)}
      >
        <TagIcon aria-hidden />
        {filtering && filter.kept.size + filter.hidden.size}
      </Button>
    );
  }
  return (
    <Popover
      open
      onOpenChange={(next, { reason, event }) => {
        // The field sits outside the list, so pressing it or focusing it leaves neither.
        const goingTo =
          reason === "outside-press"
            ? event.target
            : reason === "focus-out" && event instanceof FocusEvent
              ? event.relatedTarget
              : null;
        if (!next && !isInside(goingTo)) {
          close({ refocus: reason === "escape-key" });
        }
      }}
    >
      <div ref={field} className={cn(FIELD_SURFACE, "pr-2")}>
        <TagIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <input
          ref={input}
          aria-label="Find a tag"
          placeholder="Find a tag..."
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={(event) => {
            // A press on the page, which moves the focus nowhere, closes it as a press outside.
            if (event.relatedTarget !== null && !isInside(event.relatedTarget)) {
              close({ refocus: false });
            }
          }}
          onKeyDown={(event) => {
            const [first] = found;
            if (event.key === "Enter" && first !== undefined) {
              event.preventDefault();
              const state = tagFilterStateOf(filter, first.id);
              choose(first, state === "kept" ? "none" : "kept");
            } else if (event.key === "Escape") {
              event.preventDefault();
              close({ refocus: true });
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              list.current?.querySelector<HTMLElement>(TAG_CHOICES)?.focus();
            }
          }}
          className={cn(GROWING_INPUT, "w-[190px]")}
        />
        {/* In the field, so the focus guards Base UI puts beside the list, which pass Tab on
            into it, count as the field. */}
        <PopoverContent
          ref={list}
          anchor={field}
          align="start"
          initialFocus={false}
          finalFocus={false}
          className="w-(--anchor-width) min-w-56 gap-1.5 p-1.5"
          onKeyDown={(event) => {
            // Base UI passes Tab on around a popover's trigger, which this field isn't: Shift+Tab
            // from the first button goes back to the field, and Tab from the last one closes it.
            const buttons = event.currentTarget.querySelectorAll("button");
            if (event.key !== "Tab") {
              return;
            } else if (event.shiftKey && document.activeElement === buttons[0]) {
              event.preventDefault();
              input.current?.focus();
            } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
              event.preventDefault();
              close({ refocus: true });
            }
          }}
        >
          {tags.length === 0 ? (
            <p className="px-1.5 py-1 text-muted-foreground">
              No tags yet. Tag cards in their window.
            </p>
          ) : found.length === 0 ? (
            <p className="px-1.5 py-1 text-muted-foreground">No such tag.</p>
          ) : (
            <ul
              aria-label="Tags to filter by"
              className="scroll-fade-y flex max-h-64 flex-col overflow-y-auto"
              onKeyDown={(event) => stepThroughTags(event, input.current)}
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
      </div>
    </Popover>
  );
}

/**
 * Moves the focus to the next or the previous tag with the arrow keys, and from the first one
 * back up to `field`.
 */
function stepThroughTags(event: KeyboardEvent<HTMLUListElement>, field: HTMLElement | null): void {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (step === 0) {
    return;
  }
  event.preventDefault();
  const choices = [...event.currentTarget.querySelectorAll<HTMLElement>(TAG_CHOICES)];
  const next = choices.findIndex((choice) => choice.contains(document.activeElement)) + step;
  if (next < 0) {
    field?.focus();
  } else {
    choices[Math.min(next, choices.length - 1)]?.focus();
  }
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
        data-tag-choice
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
