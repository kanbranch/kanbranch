import type { Card } from "@kanbranch/api-client";
import { LockIcon } from "lucide-react";
import { useCallback, useRef } from "react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { BlockerLines, listSpotFor } from "./blocker-lines";
import type { Blockers } from "./board-lanes";
import { CardLine } from "./card-line";

/** Long enough that a pointer on its way across the board doesn't open every lock it passes. */
const HOVER_DELAY_MS = 150;

/**
 * Says that `card` is locked. Hovering over it, or pressing it, as with touch or the keyboard,
 * lists the cards that keep it locked, with a line to each. On a board the list opens to the
 * right, clear of the cards.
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
  const lockRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLUListElement>(null);
  const anchor = useCallback(() => {
    const lock = lockRef.current;
    return lock && { getBoundingClientRect: () => anchorRect(lock, listRef.current) };
  }, []);

  return (
    <Popover>
      <PopoverTrigger
        ref={lockRef}
        openOnHover
        delay={HOVER_DELAY_MS}
        aria-label={`Locked: what blocks "${card.title}"`}
        className={cn("outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
      >
        <LockIcon data-icon="inline-start" className="size-3" aria-hidden />
        Locked
      </PopoverTrigger>
      <PopoverContent
        ref={listRef}
        anchor={anchor}
        side="right"
        align="start"
        sideOffset={0}
        // It is inside the card for React, where a double click edits the card.
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <PopoverTitle className="text-muted-foreground text-xs">Blocked by</PopoverTitle>
        <ul ref={rowsRef} className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
          {blockers.cards.map((blocker) => (
            <li key={blocker.card.id} className="flex">
              <CardLine placed={blocker} />
            </li>
          ))}
        </ul>
        {blockers.enough !== undefined && (
          <p className="border-t pt-2 text-muted-foreground text-xs wrap-anywhere">
            Enough to unlock it: {blockers.enough}.
          </p>
        )}
        <BlockerLines
          lock={lockRef}
          list={listRef}
          rows={rowsRef}
          cardIds={blockers.cards.map((blocker) => blocker.card.id)}
        />
      </PopoverContent>
    </Popover>
  );
}

/** What the list opens beside: the place picked for it on a board, or else the lock. */
function anchorRect(lock: Element, list: HTMLElement | null): DOMRect {
  const spot = list === null ? undefined : listSpotFor(lock, list);
  return spot === undefined
    ? lock.getBoundingClientRect()
    : DOMRect.fromRect({ x: spot.x, y: spot.y });
}
