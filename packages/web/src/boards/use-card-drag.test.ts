import type { BoardDetail } from "@kanbranch/api-client";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { cardOrder } from "./board-lanes";
import { applyPlacement, type CardPlacement } from "./card-moves";
import { useCardDrag } from "./use-card-drag";

type Handlers = ReturnType<typeof useCardDrag>["handlers"];
type StartArguments = Parameters<NonNullable<Handlers["onDragStart"]>>;
type OverArguments = Parameters<NonNullable<Handlers["onDragOver"]>>;
type EndArguments = Parameters<NonNullable<Handlers["onDragEnd"]>>;

/** The hook on a board, driven by the parts of dnd-kit's events it reads: jsdom can't drag. */
function setUp() {
  const onDrop = vi.fn((_placement: CardPlacement) => Promise.resolve());
  const stop = vi.fn();
  const manager = {
    actions: { stop },
    dragOperation: { shape: null, position: { current: { x: 0, y: 0 } } },
  };
  const { result, rerender } = renderHook(({ board }) => useCardDrag(board, onDrop), {
    initialProps: { board: fixtureBoard() },
  });

  function eventFor(cardId: string, targetId: string | null, canceled = false) {
    const source = { id: cardId, manager };
    const target = targetId === null ? null : { id: targetId };
    return { canceled, operation: { source, target, canceled }, preventDefault: () => {} };
  }

  return {
    onDrop,
    stop,
    order: () => result.current.order,
    setBoard: (board: BoardDetail) => rerender({ board }),
    start: (cardId: string) =>
      act(() => {
        const args = [eventFor(cardId, null), manager] as unknown as StartArguments;
        result.current.handlers.onDragStart?.(...args);
      }),
    over: (cardId: string, targetId: string) =>
      act(() => {
        const args = [eventFor(cardId, targetId), manager] as unknown as OverArguments;
        result.current.handlers.onDragOver?.(...args);
      }),
    end: (cardId: string, { canceled = false } = {}) =>
      act(async () => {
        const args = [eventFor(cardId, cardId, canceled), manager] as unknown as EndArguments;
        result.current.handlers.onDragEnd?.(...args);
      }),
  };
}

function without(board: BoardDetail, cardId: string): BoardDetail {
  return { ...board, cards: board.cards.filter((card) => card.id !== cardId) };
}

describe("useCardDrag", () => {
  it("shows the drag, and drops the card where it shows it", async () => {
    const drag = setUp();
    drag.start("launch");
    drag.over("launch", "docs");
    expect(drag.order().todo).toEqual(["repo", "launch", "docs"]);

    await drag.end("launch");
    expect(drag.onDrop).toHaveBeenCalledExactlyOnceWith({
      cardId: "launch",
      columnId: "todo",
      beforeId: "docs",
    });
  });

  it("goes back to the board's order when the drag is canceled", async () => {
    const drag = setUp();
    drag.start("launch");
    drag.over("launch", "docs");
    await drag.end("launch", { canceled: true });

    expect(drag.order()).toEqual(cardOrder(fixtureBoard()));
    expect(drag.onDrop).not.toHaveBeenCalled();
  });

  it("goes on when the board changes under it", async () => {
    const drag = setUp();
    drag.start("launch");
    drag.over("launch", "docs");
    drag.setBoard(
      applyPlacement(fixtureBoard(), { cardId: "docs", columnId: "done", beforeId: "spec" }),
    );
    expect(drag.order()).toMatchObject({ todo: ["repo", "launch"], done: ["docs", "spec"] });

    drag.over("launch", "repo");
    expect(drag.order().todo).toEqual(["launch", "repo"]);

    await drag.end("launch");
    expect(drag.onDrop).toHaveBeenCalledExactlyOnceWith({
      cardId: "launch",
      columnId: "todo",
      beforeId: "repo",
    });
  });

  it("drops nothing when the board already has the card where the drag does", async () => {
    const drag = setUp();
    drag.start("launch");
    drag.over("launch", "docs");
    drag.setBoard(
      applyPlacement(fixtureBoard(), { cardId: "launch", columnId: "todo", beforeId: "docs" }),
    );
    await drag.end("launch");

    expect(drag.onDrop).not.toHaveBeenCalled();
  });

  it("ends the drag when its card is deleted, and moves no other card", async () => {
    const drag = setUp();
    drag.start("docs");
    const board = without(fixtureBoard(), "docs");
    drag.setBoard(board);
    expect(drag.stop).toHaveBeenCalledExactlyOnceWith({ canceled: true });

    drag.over("docs", "api");
    expect(drag.order()).toEqual(cardOrder(board));

    await drag.end("docs");
    expect(drag.onDrop).not.toHaveBeenCalled();
  });

  it("keeps the dropped card in place until the move settles", async () => {
    const drag = setUp();
    const move = Promise.withResolvers<void>();
    drag.onDrop.mockReturnValueOnce(move.promise);
    drag.start("launch");
    drag.over("launch", "docs");
    await drag.end("launch");
    expect(drag.order().todo).toEqual(["repo", "launch", "docs"]);

    await act(async () => move.resolve());
    expect(drag.order()).toEqual(cardOrder(fixtureBoard()));
  });
});
