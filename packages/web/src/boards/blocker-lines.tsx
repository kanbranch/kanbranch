import { type RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { Point, Rect } from "@/components/window-position";
import { clippedTo, linePath, listSpot } from "./blocker-layout";

/** Marks the element of a board view that holds its cards. */
export const BOARD_VIEW_MARK = { "data-board-view": "" };
const BOARD_VIEW = "[data-board-view]";

/** Marks the element that draws a card in a board view, so lines can find it. */
export function cardMark(cardId: string): { "data-card-id": string } {
  return { "data-card-id": cardId };
}
const CARD = "[data-card-id]";

/**
 * Where `list` goes to show what blocks the card around `lock` without covering the cards on
 * screen. Undefined outside a board view.
 */
export function listSpotFor(lock: Element, list: HTMLElement): Point | undefined {
  const view = lock.closest(BOARD_VIEW);
  const card = lock.closest(CARD);
  if (view === null || card === null) {
    return undefined;
  }
  const cards = [...view.querySelectorAll(CARD)]
    .map((other) => visibleRect(other, view))
    .filter(({ width, height }) => width > 0 && height > 0);
  // Its box would be smaller while it zooms in.
  const size = { width: list.offsetWidth, height: list.offsetHeight };
  return listSpot(visibleRect(card, view), size, cards, rectOf(view));
}

/**
 * Thin curves over the board, from each row of the list of what blocks a card to the card it
 * names. They follow both as the board scrolls, zooms or changes. A card scrolled out of its
 * column gets a line to the edge it went past.
 */
export function BlockerLines({
  lock,
  list,
  rows,
  cardIds,
}: {
  lock: RefObject<Element | null>;
  /** The whole pop-up, which the lines start at the sides of. */
  list: RefObject<Element | null>;
  /** The element whose children are the rows, one for each of `cardIds`. */
  rows: RefObject<Element | null>;
  cardIds: readonly string[];
}) {
  const svg = useRef<SVGSVGElement>(null);
  const dotId = useId();

  useEffect(() => {
    // Nothing tells when a card moves by a transform, as in the tree, so every frame looks.
    let frame = requestAnimationFrame(function draw() {
      drawLines(svg.current, lock.current, list.current, rows.current);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [lock, list, rows]);

  return createPortal(
    <svg
      ref={svg}
      aria-hidden
      data-slot="blocker-lines"
      className="fade-in-0 pointer-events-none fixed inset-0 z-40 size-full animate-in fill-none stroke-muted-foreground duration-200"
    >
      <marker id={dotId} viewBox="-3 -3 6 6" markerWidth="6" markerHeight="6">
        <circle r="2.5" className="fill-muted-foreground stroke-none" />
      </marker>
      {cardIds.map((cardId) => (
        <path key={cardId} data-line-to={cardId} markerEnd={`url(#${dotId})`} />
      ))}
    </svg>,
    document.body,
  );
}

function drawLines(
  svg: Element | null,
  lock: Element | null,
  list: Element | null,
  rows: Element | null,
): void {
  const view = lock?.closest(BOARD_VIEW);
  if (svg === null || list === null || rows === null || view === null || view === undefined) {
    return;
  }
  const cards = new Map(
    [...view.querySelectorAll<HTMLElement>(CARD)].map((card) => [card.dataset.cardId, card]),
  );
  svg.querySelectorAll<SVGPathElement>("[data-line-to]").forEach((line, index) => {
    const card = cards.get(line.dataset.lineTo);
    const row = rows.children[index];
    if (card === undefined || row === undefined) {
      line.removeAttribute("d");
      return;
    }
    const { y, height } = visibleRect(row, list);
    const target = visibleRect(card, view);
    line.setAttribute("d", linePath(rectOf(list), y + height / 2, target, rectOf(view)));
  });
}

/** The box of `element` less what the elements around it, up to `container`, cut off. */
function visibleRect(element: Element, container: Element): Rect {
  let rect = rectOf(element);
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    if (parent === container || getComputedStyle(parent).overflow !== "visible") {
      rect = clippedTo(rect, rectOf(parent));
    }
    if (parent === container) {
      break;
    }
  }
  return rect;
}

function rectOf(element: Element): Rect {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}
