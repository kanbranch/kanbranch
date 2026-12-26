import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDragPan, withoutMenuAfterDrag } from "./use-drag-pan";

function Board({ button }: { button: number }) {
  const handlers = useDragPan(button);
  return (
    <div data-testid="board" style={{ overflowX: "auto" }} {...handlers}>
      <div data-testid="column" style={{ overflowY: "auto" }}>
        <p>A card</p>
        <input aria-label="New card" />
      </div>
    </div>
  );
}

/** Gives `element` content larger than itself, which jsdom, laying nothing out, doesn't. */
function overflowing(element: HTMLElement, size: Record<string, number>): HTMLElement {
  for (const [name, value] of Object.entries(size)) {
    Object.defineProperty(element, name, { configurable: true, value });
  }
  return element;
}

function renderBoard(button = 2): { board: HTMLElement; column: HTMLElement } {
  render(<Board button={button} />);
  return {
    board: overflowing(screen.getByTestId("board"), { scrollWidth: 1200, clientWidth: 400 }),
    column: overflowing(screen.getByTestId("column"), { scrollHeight: 900, clientHeight: 300 }),
  };
}

/** Presses `button` on `target` at (100, 100) and moves the pointer by `x` and `y`. */
function drag(target: HTMLElement, button: number, x: number, y: number): void {
  fireEvent.pointerDown(target, { button, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(target, { pointerId: 1, clientX: 100 + x, clientY: 100 + y });
}

describe("useDragPan", () => {
  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  it("moves the board sideways and the column under the pointer up and down", () => {
    const { board, column } = renderBoard();

    drag(screen.getByText("A card"), 2, -150, -80);
    expect(board.scrollLeft).toBe(150);
    expect(column.scrollTop).toBe(80);
    expect(board.hasAttribute("data-panning")).toBe(true);

    fireEvent.pointerUp(board, { pointerId: 1 });
    expect(board.hasAttribute("data-panning")).toBe(false);
    // The menu the release opens is turned down, as the press was a drag, wherever it ended.
    expect(fireEvent.contextMenu(document.body)).toBe(false);
    expect(fireEvent.contextMenu(board)).toBe(true);
  });

  it("forgets a pan's menu at the next press, if the browser opened none", () => {
    const { board } = renderBoard();

    drag(screen.getByText("A card"), 2, -150, 0);
    fireEvent.pointerUp(board, { pointerId: 1 });
    fireEvent.pointerDown(document.body, { button: 0 });

    expect(fireEvent.contextMenu(document.body)).toBe(true);
  });

  it("keeps the menu for a right click that barely moves", () => {
    const { board } = renderBoard();

    drag(screen.getByText("A card"), 2, 2, 1);
    fireEvent.pointerUp(board, { pointerId: 1 });

    expect(board.scrollLeft).toBe(0);
    expect(fireEvent.contextMenu(board)).toBe(true);
  });

  it("turns the menu down while the button is held, where browsers open it then", () => {
    renderBoard();

    fireEvent.pointerDown(screen.getByText("A card"), { button: 2, pointerId: 1 });

    expect(fireEvent.contextMenu(screen.getByText("A card"))).toBe(false);
  });

  it("pans with the middle button when given, without the browser's own scrolling", () => {
    const { board } = renderBoard(1);
    const card = screen.getByText("A card");

    drag(card, 1, -150, 0);
    expect(fireEvent.mouseDown(card, { button: 1 })).toBe(false);
    expect(board.scrollLeft).toBe(150);
    fireEvent.pointerUp(board, { pointerId: 1 });
    expect(fireEvent.contextMenu(board)).toBe(true);

    drag(card, 2, -50, 0);
    expect(board.scrollLeft).toBe(150);
  });

  it("leaves the left button and fields alone", () => {
    const { board } = renderBoard();

    drag(screen.getByText("A card"), 0, -150, 0);
    fireEvent.pointerUp(board, { pointerId: 1 });
    drag(screen.getByRole("textbox", { name: "New card" }), 2, -150, 0);

    expect(board.scrollLeft).toBe(0);
    expect(fireEvent.contextMenu(screen.getByRole("textbox", { name: "New card" }))).toBe(true);
  });
});

describe("withoutMenuAfterDrag", () => {
  /** Presses the right button, where the system opens menus on the press, and lets go `by` further. */
  function rightPress(by: number): number {
    const onContextMenu = vi.fn();
    render(
      <div
        role="application"
        onPointerDownCapture={withoutMenuAfterDrag}
        onContextMenu={onContextMenu}
      />,
    );
    const tree = screen.getByRole("application");
    fireEvent.pointerDown(tree, { button: 2, clientX: 10, clientY: 10 });
    fireEvent.contextMenu(tree, { button: 2 });
    expect(onContextMenu).not.toHaveBeenCalled();
    fireEvent.pointerMove(tree, { clientX: 10 + by, clientY: 10 });
    fireEvent.pointerUp(tree, { button: 2, clientX: 10 + by, clientY: 10 });
    return onContextMenu.mock.calls.length;
  }

  it("opens a menu on release when the press didn't move", () => {
    expect(rightPress(0)).toBe(1);
  });

  it("opens none after a drag", () => {
    expect(rightPress(40)).toBe(0);
  });
});
