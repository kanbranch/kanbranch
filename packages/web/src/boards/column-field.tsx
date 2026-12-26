import type { BoardDetail } from "@kanbranch/api-client";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CategoryDot } from "./category-dot";

const NO_COLUMNS: ReadonlySet<string> = new Set();

/**
 * The field of a card's form that picks its column, each with its category's dot. The columns in
 * `closed`, which the board's lock policy keeps the card out of, show but can't be picked. Those
 * in `hidden`, which the tree hides, say so.
 */
export function ColumnField({
  board,
  columnId,
  closed = NO_COLUMNS,
  hidden = NO_COLUMNS,
  onChange,
  className,
}: {
  board: BoardDetail;
  columnId: string;
  closed?: ReadonlySet<string>;
  hidden?: ReadonlySet<string>;
  onChange: (columnId: string) => void;
  className?: string;
}) {
  const id = useId();
  const items = board.columns.map((column) => ({ value: column.id, label: column.name }));
  const shown = board.columns.find((column) => column.id === columnId);

  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>Column</Label>
      <Select<string>
        items={items}
        value={columnId}
        onValueChange={(value) => {
          if (value !== null) {
            onChange(value);
          }
        }}
      >
        <SelectTrigger id={id} className="w-full">
          {shown !== undefined && <CategoryDot category={shown.category} />}
          <SelectValue />
        </SelectTrigger>
        <SelectContent sideOffset={6} alignItemWithTrigger={false}>
          {board.columns.map((column) => {
            const isClosed = closed.has(column.id);
            return (
              <SelectItem key={column.id} value={column.id} disabled={isClosed}>
                <span className="flex items-center gap-2">
                  <CategoryDot category={column.category} />
                  {column.name}
                  {isClosed && <span className="text-muted-foreground text-xs">Locked</span>}
                  {hidden.has(column.id) && (
                    <span className="text-muted-foreground text-xs">Hidden</span>
                  )}
                </span>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
