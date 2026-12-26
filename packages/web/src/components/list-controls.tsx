import { ArrowUpDownIcon, LayoutGridIcon, ListIcon } from "lucide-react";
import type { ReactNode } from "react";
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
import { choiceOf } from "@/lib/choice";
import { cn } from "@/lib/utils";
import { CONTROL_SURFACE } from "./control-surface";
import {
  type ListSort,
  SORT_KEYS,
  SORT_ORDER_LABELS,
  SORT_ORDERS,
  type Sort,
  type SortKey,
} from "./list-order";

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

/** A menu that orders a list by a date or the names, either way, or as the viewer dragged it. */
export function SortMenu({
  sort,
  onSortChange,
}: {
  sort: ListSort;
  onSortChange: (sort: ListSort) => void;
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
        <SortChoices
          keys={SORT_KEYS}
          labels={SORT_KEY_LABELS}
          sort={sort}
          onSortChange={onSortChange}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * The inside of a sort menu: what to sort by, among `keys`, and which way, which the `manual`
 * order has no use for.
 */
export function SortChoices<Key extends string>({
  keys,
  labels,
  sort,
  onSortChange,
}: {
  keys: readonly Key[];
  labels: Readonly<Record<Key, string>>;
  sort: Sort<Key>;
  onSortChange: (sort: Sort<Key>) => void;
}) {
  return (
    <>
      <MenuChoices
        title="Sort by"
        options={keys}
        labels={labels}
        value={sort.key}
        onValueChange={(key) => onSortChange({ ...sort, key })}
      />
      <DropdownMenuSeparator />
      <MenuChoices
        title="Order"
        options={SORT_ORDERS}
        labels={SORT_ORDER_LABELS}
        value={sort.order}
        onValueChange={(order) => onSortChange({ ...sort, order })}
        disabled={sort.key === "manual"}
      />
    </>
  );
}

/** A part of a menu, under `title`, that picks one of `options`; none is picked while `value` is null. */
export function MenuChoices<Option extends string>({
  title,
  options,
  labels,
  value,
  onValueChange,
  disabled = false,
}: {
  title: string;
  options: readonly Option[];
  labels: Readonly<Record<Option, string>>;
  value: Option | null;
  onValueChange: (value: Option) => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{title}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={value ?? ""}
        disabled={disabled}
        onValueChange={(chosen: string) => onValueChange(choiceOf(chosen, options))}
      >
        {options.map((option) => (
          <DropdownMenuRadioItem key={option} value={option}>
            {labels[option]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}

/** Two buttons in one frame that show a list's items as a grid of cards or as rows. */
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
