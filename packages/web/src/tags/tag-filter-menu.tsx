import type { Tag } from "@kanbranch/api-client";
import { TagIcon } from "lucide-react";
import { ColorDot } from "@/boards/level-colors";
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
import { withTagToggled } from "./tags";

/**
 * The button in a board's bar that keeps only the cards with any of the chosen tags, by tag id.
 * While it keeps some, it is pressed and shows how many tags it keeps.
 */
export function TagFilterMenu({
  tags,
  filter,
  onFilterChange,
}: {
  tags: readonly Tag[];
  filter: ReadonlySet<string>;
  onFilterChange: (filter: ReadonlySet<string>) => void;
}) {
  const kept = tags.filter((tag) => filter.has(tag.id)).map((tag) => tag.name);
  const filtering = kept.length > 0;
  const label = filtering ? `Filter by tag: ${kept.join(", ")}` : "Filter by tag";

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
              filtering ? "gap-1 bg-active px-2 text-foreground" : "size-8",
            )}
          />
        }
      >
        <TagIcon aria-hidden />
        {filtering && kept.length}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-72 min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show cards tagged</DropdownMenuLabel>
          {tags.length === 0 && (
            <p className="px-1.5 py-1 text-muted-foreground text-sm">
              No tags yet. Tag cards in their window.
            </p>
          )}
          {tags.map((tag) => (
            <DropdownMenuCheckboxItem
              key={tag.id}
              checked={filter.has(tag.id)}
              onCheckedChange={(checked) => onFilterChange(withTagToggled(filter, tag.id, checked))}
            >
              <ColorDot color={tag.color} className="size-2" />
              <span className="truncate">{tag.name}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        {filtering && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onFilterChange(new Set())}>
              Show all cards
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
