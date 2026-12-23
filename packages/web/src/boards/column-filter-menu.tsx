import type { Column } from "@kanbranch/api-client";
import { Columns3Icon } from "lucide-react";
import { PAGE_BAR_BUTTON } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { HiddenCardLook } from "@/settings/tree-hidden-cards";
import { CategoryDot } from "./category-dot";
import { hiddenColumnsLabel, NO_COLUMNS, withColumnHidden } from "./hidden-columns";

const LOOK_TEXT: Readonly<Record<HiddenCardLook, string>> = {
  faint: "Cards of hidden columns show faint. Settings can leave them out.",
  gone: "Cards of hidden columns are left out. Settings can show them faint.",
};

/**
 * The button in a board's bar that hides the cards of some of its `columns` in the tree, from a
 * menu of them, which stays open while they are picked. While it hides any, the button is pressed
 * and shows how many.
 */
export function ColumnFilterMenu({
  columns,
  hidden,
  look,
  onHiddenChange,
}: {
  columns: readonly Column[];
  hidden: ReadonlySet<string>;
  look: HiddenCardLook;
  onHiddenChange: (hidden: ReadonlySet<string>) => void;
}) {
  const hiding = hidden.size > 0;
  const label = hiddenColumnsLabel(hidden);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        render={
          <Button
            variant="ghost"
            className={cn(
              PAGE_BAR_BUTTON,
              hiding ? "gap-1 bg-active px-2 text-foreground" : "size-8",
            )}
          />
        }
      >
        <Columns3Icon aria-hidden />
        {hiding && hidden.size}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Columns shown in the tree</DropdownMenuLabel>
          {columns.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={!hidden.has(column.id)}
              onCheckedChange={(shown) =>
                onHiddenChange(withColumnHidden(hidden, column.id, !shown))
              }
            >
              <CategoryDot category={column.category} />
              <span className="min-w-0 truncate">{column.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        {hiding && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onHiddenChange(NO_COLUMNS)}>
              Show all columns
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <p className="px-1.5 py-1 text-muted-foreground text-xs">{LOOK_TEXT[look]}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
