import { ArrowUpDownIcon, LayoutGridIcon, ListIcon, SearchIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useReturnFocus } from "@/components/use-return-focus";
import { choiceOf } from "@/lib/choice";
import { cn } from "@/lib/utils";
import {
  SORT_KEYS,
  SORT_ORDERS,
  type SortKey,
  type SortOrder,
  type WorkspaceSort,
} from "./workspace-list";

/** The look of the controls that aren't buttons, matching the outlined ones. */
const CONTROL_SURFACE =
  "h-[30px] rounded-md border border-border bg-background dark:border-input dark:bg-input/30";

export const VIEWS = ["grid", "list"] as const;
export type View = (typeof VIEWS)[number];

const VIEW_ICONS: Record<View, ReactNode> = {
  grid: <LayoutGridIcon aria-hidden />,
  list: <ListIcon aria-hidden />,
};

const SORT_KEY_LABELS: Record<SortKey, string> = {
  created: "Creation date",
  modified: "Modification date",
  name: "Name",
  manual: "Custom order",
};

const SORT_KEY_SHORT_LABELS: Record<SortKey, string> = {
  created: "Created",
  modified: "Modified",
  name: "Name",
  manual: "Custom",
};

const SORT_ORDER_LABELS: Record<SortOrder, string> = {
  asc: "Ascending",
  desc: "Descending",
};

/**
 * A button that opens into a search field. The field shows what the URL holds, and writes each
 * change there through `onQueryChange`; Escape or its X empties and closes it.
 */
export function WorkspaceSearch({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const [open, setOpen] = useState(query !== "");
  const [draft, setDraft] = useState(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useReturnFocus<HTMLButtonElement>(open);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open && !wasOpen.current) {
      inputRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  // The URL changes from elsewhere too, such as the sidebar's Home link. While the viewer types,
  // it only trails behind the field.
  const followUrl = useEffectEvent((url: string) => {
    if (document.activeElement !== inputRef.current) {
      setDraft(url);
    }
  });
  useEffect(() => followUrl(query), [query]);

  function change(next: string): void {
    setDraft(next);
    onQueryChange(next);
  }

  function close(): void {
    change("");
    setOpen(false);
  }

  if (!open) {
    return (
      <IconButton ref={buttonRef} label="Search workspaces" onClick={() => setOpen(true)}>
        <SearchIcon aria-hidden />
      </IconButton>
    );
  }
  return (
    <div
      className={cn(
        CONTROL_SURFACE,
        "flex items-center gap-1.5 pr-1 pl-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
      )}
    >
      <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        aria-label="Search workspaces"
        placeholder="Search workspaces"
        value={draft}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          }
        }}
        className="w-[170px] min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
      />
      <IconButton
        label="Clear search"
        variant="ghost"
        className="size-5 rounded-sm text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5"
        onClick={close}
      >
        <XIcon aria-hidden />
      </IconButton>
    </div>
  );
}

/**
 * A menu that orders the workspaces by a date or their names, either way, or as the viewer
 * dragged them.
 */
export function SortMenu({
  sort,
  onSortChange,
}: {
  sort: WorkspaceSort;
  onSortChange: (sort: WorkspaceSort) => void;
}) {
  const keyLabel = SORT_KEY_SHORT_LABELS[sort.key];
  const manual = sort.key === "manual";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={
          manual
            ? `Sort by ${keyLabel}`
            : `Sort by ${keyLabel}, ${SORT_ORDER_LABELS[sort.order].toLowerCase()}`
        }
        render={<Button variant="outline" className="h-[30px] rounded-md px-2.5 text-[13px]" />}
      >
        <ArrowUpDownIcon aria-hidden />
        {keyLabel} {!manual && (sort.order === "asc" ? "↑" : "↓")}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={sort.key}
            onValueChange={(key: string) =>
              onSortChange({ ...sort, key: choiceOf(key, SORT_KEYS) })
            }
          >
            {SORT_KEYS.map((key) => (
              <DropdownMenuRadioItem key={key} value={key}>
                {SORT_KEY_LABELS[key]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Order</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={sort.order}
            disabled={manual}
            onValueChange={(order: string) =>
              onSortChange({ ...sort, order: choiceOf(order, SORT_ORDERS) })
            }
          >
            {SORT_ORDERS.map((order) => (
              <DropdownMenuRadioItem key={order} value={order}>
                {SORT_ORDER_LABELS[order]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Two buttons in one frame that show the workspaces as a grid of cards or as a list. */
export function ViewToggle({
  view,
  onViewChange,
}: {
  view: View;
  onViewChange: (view: View) => void;
}) {
  return (
    <fieldset aria-label="View" className={cn(CONTROL_SURFACE, "flex items-center gap-0.5 p-0.5")}>
      {VIEWS.map((option) => {
        const label = option === "grid" ? "Grid" : "List";
        return (
          <Tooltip key={option}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={label}
                  aria-pressed={view === option}
                  onClick={() => onViewChange(option)}
                  className="grid size-6 place-items-center rounded-[6px] text-muted-foreground outline-none ring-ring hover:text-foreground focus-visible:ring-2 aria-pressed:bg-active aria-pressed:text-foreground [&>svg]:size-4"
                />
              }
            >
              {VIEW_ICONS[option]}
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </fieldset>
  );
}
