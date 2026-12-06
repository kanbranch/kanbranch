import type { ColumnCategory } from "@kanbranch/core";
import { cn } from "@/lib/utils";

const CATEGORY_COLOR: Record<ColumnCategory, string> = {
  not_started: "bg-muted-foreground/40",
  active: "bg-sky-500",
  done: "bg-emerald-500",
};

/** A colored dot for a column's category, shown next to the column's name. */
export function CategoryDot({ category }: { category: ColumnCategory }) {
  return (
    <span aria-hidden className={cn("size-2 shrink-0 rounded-full", CATEGORY_COLOR[category])} />
  );
}
