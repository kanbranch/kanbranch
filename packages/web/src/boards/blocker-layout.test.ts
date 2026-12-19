import { describe, expect, it } from "vitest";
import type { Rect } from "@/components/window-position";
import { beamPath, clippedTo, linePath, listSpot, type RoundedRect } from "./blocker-layout";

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

describe("beamPath", () => {
  const list: RoundedRect = { x: 500, y: 300, ...LIST, radius: 0 };
  const left: RoundedRect = { x: 100, y: 100, width: 200, height: 60, radius: 0 };
  const above: RoundedRect = { x: 480, y: 100, width: 250, height: 60, radius: 0 };

  it("spans the card's side and the list's that face each other", () => {
    expect(beamPath(left, list)).toBe(
      "M 300 100 C 400 100, 400 300, 500 300 L 500 400 C 400 400, 400 160, 300 160 Z",
    );
    expect(beamPath({ ...left, x: 900 }, list)).toBe(
      "M 900 100 C 800 100, 800 300, 700 300 L 700 400 C 800 400, 800 160, 900 160 Z",
    );
  });

  it("goes from edge to edge when the list is under the card", () => {
    expect(beamPath(above, list)).toBe(
      "M 480 160 C 480 230, 500 230, 500 300 L 700 300 C 700 230, 730 230, 730 160 Z",
    );
  });

  it("starts and ends over round corners, along the edges they round off", () => {
    const roundList = { ...list, radius: 8 };

    expect(beamPath({ ...left, radius: 12 }, roundList)).toBe(
      "M 288 100 C 400 100, 400 300, 508 300 L 508 400 C 400 400, 400 160, 288 160 Z",
    );
    expect(beamPath({ ...above, radius: 12 }, roundList)).toBe(
      "M 480 148 C 480 230, 500 230, 500 308 L 700 308 C 700 230, 730 230, 730 148 Z",
    );
    // No corner is rounder than half its box's shorter side.
    expect(beamPath({ ...left, radius: 50 }, list)).toMatch(/^M 270 100 /);
  });

  it("has nothing to span when the list covers part of the card", () => {
    const covered = { x: 550, y: 320, width: 250, height: 60, radius: 0 };

    expect(beamPath(covered, list)).toBeUndefined();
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
