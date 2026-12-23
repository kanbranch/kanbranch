import { ArrowUpDownIcon } from "lucide-react";
import { SortChoices } from "@/components/list-controls";
import { SORT_ORDER_LABELS } from "@/components/list-order";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  isSorted,
  LANE_SORT_KEYS,
  LANE_SORT_LABELS,
  type LaneSort,
  type LaneSortKey,
} from "./lane-sorts";

const SHORT_LABELS: Readonly<Record<LaneSortKey, string>> = {
  created: "Created",
  modified: "Modified",
  priority: "Priority",
  complexity: "Complexity",
  score: "Score",
  manual: "Custom",
};

/** What a column's sort is, in words, e.g. "Creation date, descending". */
export function laneSortText(sort: LaneSort): string {
  const key = LANE_SORT_LABELS[sort.key];
  return isSorted(sort) ? `${key}, ${SORT_ORDER_LABELS[sort.order].toLowerCase()}` : key;
}

/**
 * The button in a column's header that sorts its cards for the viewer. A sorted column shows how
 * it is sorted on the button.
 */
export function LaneSortMenu({
  columnName,
  sort,
  onSortChange,
  disabled,
}: {
  columnName: string;
  sort: LaneSort;
  onSortChange: (sort: LaneSort) => void;
  disabled?: boolean;
}) {
  const sorted = isSorted(sort);
  const label = `Sort column ${columnName}: ${laneSortText(sort)}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={laneSortText(sort)}
        disabled={disabled}
        render={
          <Button
            variant="ghost"
            size={sorted ? "xs" : "icon-xs"}
            className={cn(sorted ? "bg-active" : "text-muted-foreground")}
          />
        }
      >
        <ArrowUpDownIcon aria-hidden />
        {sorted && `${SHORT_LABELS[sort.key]} ${sort.order === "asc" ? "↑" : "↓"}`}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        <SortChoices
          keys={LANE_SORT_KEYS}
          labels={LANE_SORT_LABELS}
          sort={sort}
          onSortChange={onSortChange}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
