import type { Popover as BasePopover } from "@base-ui/react/popover";
import type { Card } from "@kanbranch/api-client";
import { LockIcon } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { BlockerLines, cardAround, isOnBeam, listSpotFor, pointAtCard } from "./blocker-lines";
import { BlockerLinks, useDrawsLinks } from "./blocker-links";
import type { Blockers } from "./board-lanes";
import { useShowCard } from "./card-actions";
import { CardLine } from "./card-line";

/** Long enough that a pointer on its way across the board doesn't open every lock it passes. */
const HOVER_DELAY_MS = 150;
/** How long a pointer may stray from the list and its card before the list closes. */
const LEAVE_DELAY_MS = 200;

/** How the list opened: on hover, until the pointer leaves, or pinned by a press. */
type Opened = "hover" | "pinned";

/**
 * Says that `card` is locked. Hovering over it, or pressing it, as with touch or the keyboard,
 * lists the cards that keep it locked, with a line to each. In a view that draws links, it
 * highlights theirs instead, and the card of the row under the pointer. On a board the list opens
 * to the right, clear of the cards, and pressing a card in it closes it and shows that card.
 *
 * Opened on hover, the list stays while the pointer is on it, on the card, or on the shape that
 * joins them. A press pins it open, and the lock shows pressed, until a press outside, Escape or
 * another press on the lock.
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
  const beamRef = useRef<SVGGElement>(null);
  const showCard = useShowCard();
  const drawsLinks = useDrawsLinks();
  const blockerIds = blockers.cards.map((blocker) => blocker.card.id);
  const [pointedId, setPointedId] = useState<string | undefined>(undefined);
  const [opened, setOpened] = useState<Opened | undefined>(undefined);
  const isOpen = opened !== undefined;
  // Set while closing to show a card, which takes the focus instead of the lock.
  const leaving = useRef(false);

  const isOverList = useCallback((event: PointerEvent): boolean => {
    const lock = lockRef.current;
    const card = lock === null ? null : (cardAround(lock) ?? lock);
    const target = event.target instanceof Node ? event.target : null;
    return (
      card?.contains(target) === true ||
      listRef.current?.contains(target) === true ||
      isOnBeam(beamRef.current, event.clientX, event.clientY)
    );
  }, []);
  useCloseOnLeave(opened === "hover", isOverList, () => setOpened(undefined));

  useEffect(() => {
    if (drawsLinks && isOpen && pointedId !== undefined && lockRef.current !== null) {
      return pointAtCard(lockRef.current, pointedId);
    }
  }, [drawsLinks, isOpen, pointedId]);

  function show(cardId: string): void {
    leaving.current = true;
    setOpened(undefined);
    setPointedId(undefined);
    showCard?.(cardId);
  }

  return (
    <Popover
      open={isOpen}
      onOpenChange={(next, { reason }) => {
        leaving.current = false;
        setPointedId(undefined);
        setOpened((current) => nextOpened(current, next, reason));
      }}
    >
      <PopoverTrigger
        ref={lockRef}
        openOnHover
        delay={HOVER_DELAY_MS}
        aria-label={`Locked: what blocks "${card.title}"`}
        data-pinned={opened === "pinned" ? "" : undefined}
        className={cn(
          "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
          opened === "pinned" && "bg-active inset-shadow-pressed",
        )}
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
        finalFocus={() => !leaving.current}
        // It is inside the card for React, where a double click edits the card.
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <PopoverTitle className="text-muted-foreground text-xs">Blocked by</PopoverTitle>
        <ul
          ref={rowsRef}
          className={cn(
            "flex max-h-60 flex-col overflow-y-auto",
            showCard === undefined ? "gap-1.5" : "-mx-1 gap-0.5",
          )}
        >
          {blockers.cards.map((blocker) => (
            <li key={blocker.card.id} className="flex">
              {showCard === undefined ? (
                <CardLine placed={blocker} />
              ) : (
                <button
                  type="button"
                  title="Show on the board"
                  className="flex min-w-0 flex-1 rounded-sm px-1 py-0.5 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                  onClick={() => show(blocker.card.id)}
                  onPointerEnter={() => setPointedId(blocker.card.id)}
                  onPointerLeave={() => setPointedId(undefined)}
                  onFocus={(event) => {
                    // Not when the list takes the focus as a press opens it.
                    if (event.currentTarget.matches(":focus-visible")) {
                      setPointedId(blocker.card.id);
                    }
                  }}
                  onBlur={() => setPointedId(undefined)}
                >
                  <CardLine placed={blocker} />
                </button>
              )}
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
          cardIds={drawsLinks ? [] : blockerIds}
          beam={beamRef}
        />
        {drawsLinks && <BlockerLinks cardId={card.id} blockerIds={blockerIds} />}
      </PopoverContent>
    </Popover>
  );
}

/**
 * How the list is open after the popover asks to open or close it, for `reason`. The pointer
 * leaving the lock doesn't close it, as `useCloseOnLeave` watches where the pointer goes then,
 * and pressing the lock pins a list open on hover instead of closing it.
 */
function nextOpened(
  current: Opened | undefined,
  open: boolean,
  reason: BasePopover.Root.ChangeEventReason,
): Opened | undefined {
  if (reason === "trigger-press") {
    return open || current === "hover" ? "pinned" : undefined;
  }
  if (open) {
    return current ?? "hover";
  }
  return reason === "trigger-hover" ? current : undefined;
}

/**
 * While `active`, follows the pointer and calls `close` once it has been off what
 * `isOver` accepts, or out of the window, for `LEAVE_DELAY_MS`.
 */
function useCloseOnLeave(
  active: boolean,
  isOver: (event: PointerEvent) => boolean,
  close: () => void,
): void {
  const closeNow = useEffectEvent(close);

  useEffect(() => {
    if (!active) {
      return;
    }
    let timer: number | undefined;
    function leave(): void {
      timer ??= window.setTimeout(closeNow, LEAVE_DELAY_MS);
    }
    function follow(event: PointerEvent): void {
      if (isOver(event)) {
        window.clearTimeout(timer);
        timer = undefined;
      } else {
        leave();
      }
    }
    const page = document.documentElement;
    document.addEventListener("pointermove", follow);
    page.addEventListener("pointerleave", leave);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", follow);
      page.removeEventListener("pointerleave", leave);
    };
  }, [active, isOver]);
}

/** What the list opens beside: the place picked for it on a board, or else the lock. */
function anchorRect(lock: Element, list: HTMLElement | null): DOMRect {
  const spot = list === null ? undefined : listSpotFor(lock, list);
  return spot === undefined
    ? lock.getBoundingClientRect()
    : DOMRect.fromRect({ x: spot.x, y: spot.y });
}
