import type { Card } from "@kanbranch/api-client";
import { LockIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Blockers } from "./board-lanes";
import { CategoryDot } from "./category-dot";

/** Long enough that a pointer on its way across the board doesn't open every lock it passes. */
const HOVER_DELAY_MS = 150;

/**
 * Says that `card` is locked. Hovering over it, or pressing it, as with touch or the keyboard,
 * lists the cards that keep it locked.
 */
export function LockMark({
  card,
  blockers,
  className,
}: {
  card: Card;
  blockers: Blockers;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={HOVER_DELAY_MS}
        aria-label={`Locked: what blocks "${card.title}"`}
        className={cn("outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
      >
        <LockIcon data-icon="inline-start" className="size-3" aria-hidden />
        Locked
      </PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        // It is inside the card for React, where a double click edits the card.
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <PopoverTitle className="text-muted-foreground text-xs">Blocked by</PopoverTitle>
        <ul className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
          {blockers.cards.map((blocker) => (
            <li key={blocker.card.id} className="flex items-baseline gap-2">
              <CategoryDot category={blocker.column.category} />
              <span className="min-w-0 flex-1 wrap-anywhere">{blocker.card.title}</span>
              <span className="max-w-24 truncate text-muted-foreground text-xs">
                {blocker.column.name}
              </span>
            </li>
          ))}
        </ul>
        {blockers.enough !== undefined && (
          <p className="border-t pt-2 text-muted-foreground text-xs wrap-anywhere">
            Enough to unlock it: {blockers.enough}.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
