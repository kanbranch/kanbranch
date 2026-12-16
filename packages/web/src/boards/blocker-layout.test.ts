import { describe, expect, it } from "vitest";
import type { Rect } from "@/components/window-position";
import { clippedTo, linePath, listSpot } from "./blocker-layout";

const BOARD: Rect = { x: 0, y: 0, width: 1200, height: 800 };
const LIST = { width: 200, height: 100 };

/** The cards of a column of 250px wide ones, 60px high and 10px apart, from the top. */
function column(x: number, count: number): Rect[] {
  return Array.from({ length: count }, (_, index) => ({
    x,
    y: 10 + index * 70,
    width: 250,
    height: 60,
  }));
}

function cardAt(cards: readonly Rect[], index: number): Rect {
  const card = cards[index];
  if (card === undefined) throw new Error(`No card ${index}.`);
  return card;
}

function covers(spot: { x: number; y: number }, cards: readonly Rect[]): boolean {
  return cards.some(
    (card) =>
      spot.x < card.x + card.width &&
      spot.x + LIST.width > card.x &&
      spot.y < card.y + card.height &&
      spot.y + LIST.height > card.y,
  );
}

describe("listSpot", () => {
  it("goes right of the card, level with it, where nothing is in the way", () => {
    const cards = column(10, 5);

    expect(listSpot(cardAt(cards, 2), LIST, cards, BOARD)).toEqual({ x: 300, y: 150 });
  });

  it("moves below the cards of a short column beside it", () => {
    const first = column(10, 8);
    const cards = [...first, ...column(280, 3)];

    // The short column's last card ends at 210.
    expect(listSpot(cardAt(first, 1), LIST, cards, BOARD)).toEqual({ x: 300, y: 218 });
  });

  it("moves past full columns to the free part of the board", () => {
    const first = column(10, 11);
    const cards = [...first, ...column(280, 11), ...column(550, 11)];

    expect(listSpot(cardAt(first, 1), LIST, cards, BOARD)).toEqual({ x: 840, y: 80 });
  });

  it("goes below or left of a column at the right edge", () => {
    const short = column(940, 5);
    const full = column(940, 11);

    expect(listSpot(cardAt(short, 2), LIST, short, BOARD)).toEqual({ x: 992, y: 358 });
    expect(listSpot(cardAt(full, 2), LIST, full, BOARD)).toEqual({ x: 700, y: 150 });
  });

  it("stays on a full board, off the card itself", () => {
    const board = { ...BOARD, width: 820 };
    const last = column(550, 11);
    const cards = [...column(10, 11), ...column(280, 11), ...last];

    for (const card of last) {
      const spot = listSpot(card, LIST, cards, board);
      expect(covers(spot, [card])).toBe(false);
      expect(spot.x).toBeGreaterThanOrEqual(0);
      expect(spot.x + LIST.width).toBeLessThanOrEqual(board.width);
      expect(spot.y + LIST.height).toBeLessThanOrEqual(board.height);
    }
  });
});

describe("linePath", () => {
  const list: Rect = { x: 500, y: 300, ...LIST };

  it("joins the sides that face each other", () => {
    const left: Rect = { x: 100, y: 100, width: 200, height: 60 };
    const right: Rect = { ...left, x: 900 };

    expect(linePath(list, 320, left, BOARD)).toBe("M 500 320 C 400 320, 400 130, 300 130");
    expect(linePath(list, 320, right, BOARD)).toBe("M 700 320 C 800 320, 800 130, 900 130");
  });

  it("goes around to a card above the list, on the side with room", () => {
    const above: Rect = { x: 480, y: 100, width: 250, height: 60 };
    const narrow = { ...BOARD, width: 740 };

    expect(linePath(list, 320, above, BOARD)).toBe("M 700 320 C 770 320, 770 130, 730 130");
    expect(linePath(list, 320, above, narrow)).toBe("M 500 320 C 440 320, 440 130, 480 130");
  });
});

describe("clippedTo", () => {
  const box: Rect = { x: 0, y: 100, width: 200, height: 300 };

  it("keeps the part inside", () => {
    expect(clippedTo({ x: 10, y: 80, width: 100, height: 60 }, box)).toEqual({
      x: 10,
      y: 100,
      width: 100,
      height: 40,
    });
  });

  it("leaves the edge a box went past", () => {
    const below: Rect = { x: 10, y: 900, width: 100, height: 60 };

    expect(clippedTo(below, box)).toEqual({ x: 10, y: 400, width: 100, height: 0 });
  });
});
