import { type RefObject, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import type { Point, Rect } from "@/components/window-position";
import { beamPath, clippedTo, linePath, listSpot, type RoundedRect } from "./blocker-layout";

/** Marks the element of a board view that holds its cards. */
export const BOARD_VIEW_MARK = { "data-board-view": "" };
const BOARD_VIEW = "[data-board-view]";

/** Marks the element that draws a card in a board view, so lines can find it. */
export function cardMark(cardId: string): { "data-card-id": string } {
  return { "data-card-id": cardId };
}
const CARD = "[data-card-id]";
/** How far the shade of a locked card reaches past its edges. */
const SHADE_PAD = 4;

/** The element of the card that `element` is part of, if it is in a board view's card. */
export function cardAround(element: Element): Element | null {
  return element.closest(CARD);
}

/**
 * Whether the point `x`, `y` on the screen is on the shade of the locked card or its band, as
 * `BlockerLines` draws them in `beam` now.
 */
export function isOnBeam(beam: Element | null, x: number, y: number): boolean {
  const shapes = beam === null ? [] : [...beam.querySelectorAll<SVGGeometryElement>("rect, path")];
  // jsdom draws nothing, so it has no geometry to test.
  return shapes.some(
    (shape) => typeof shape.isPointInFill === "function" && shape.isPointInFill(new DOMPoint(x, y)),
  );
}

/** The element of the board view `view` that draws the card `cardId`, if it is there. */
export function cardElementIn(view: Element, cardId: string): HTMLElement | undefined {
  return [...view.querySelectorAll<HTMLElement>(CARD)].find(
    (card) => card.dataset.cardId === cardId,
  );
}

/**
 * Outlines the card `cardId` of the board view around `lock`, if it is there, until the returned
 * function is called.
 */
export function pointAtCard(lock: Element, cardId: string): () => void {
  const view = lock.closest(BOARD_VIEW);
  const card = view === null ? undefined : cardElementIn(view, cardId);
  card?.setAttribute("data-pointed", "");
  return () => card?.removeAttribute("data-pointed");
}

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
 * names, over a faint band from the locked card to the list. They follow the cards and the list
 * as the board scrolls, zooms or changes. A card scrolled out of its column gets a line to the
 * edge it went past. Without `cardIds`, only the band shows.
 */
export function BlockerLines({
  lock,
  list,
  rows,
  cardIds,
  beam,
}: {
  lock: RefObject<Element | null>;
  /** The whole pop-up, which the lines start at the sides of. */
  list: RefObject<Element | null>;
  /** The element whose children are the rows, one for each of `cardIds`. */
  rows: RefObject<Element | null>;
  cardIds: readonly string[];
  /** Gets the shade and the band, for `isOnBeam`. */
  beam?: RefObject<SVGGElement | null> | undefined;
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
      {/* One layer, so the card and the band over it show as one shape. */}
      <g
        ref={beam}
        data-slot="blocker-beam"
        className="fill-foreground stroke-none opacity-7 dark:opacity-12"
      >
        <rect data-beam="card" />
        <path data-beam="band" />
      </g>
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
  drawBeam(svg, lock?.closest(CARD), list, view);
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

/**
 * Shades the locked card `card` in `view`, a little past its edges, and the band from it to its
 * `list`.
 */
function drawBeam(svg: Element, card: Element | null | undefined, list: Element, view: Element) {
  const shade = svg.querySelector("[data-beam=card]");
  const band = svg.querySelector("[data-beam=band]");
  if (shade === null || band === null || card === null || card === undefined) {
    return;
  }
  const { x, y, width, height } = visibleRect(card, view);
  const around: RoundedRect = {
    x: x - SHADE_PAD,
    y: y - SHADE_PAD,
    width: width + 2 * SHADE_PAD,
    height: height + 2 * SHADE_PAD,
    radius: cornerRadiusOf(card) + SHADE_PAD,
  };
  const { radius, ...box } = around;
  for (const [name, value] of Object.entries({ ...box, rx: radius })) {
    shade.setAttribute(name, String(Math.round(value)));
  }
  const path = beamPath(around, { ...rectOf(list), radius: cornerRadiusOf(list) });
  if (path === undefined) {
    band.removeAttribute("d");
  } else {
    band.setAttribute("d", path);
  }
}

function cornerRadiusOf(element: Element): number {
  return Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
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
