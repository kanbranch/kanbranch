import type { BoardDetail } from "@kanbranch/api-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { BOARD_VIEW_MARK, cardMark } from "./blocker-lines";
import { fixtureBoard } from "./board-fixture";
import { blockersOf } from "./board-lanes";
import { LockMark } from "./lock-mark";

function renderLockOf(cardId: string, board: BoardDetail = fixtureBoard()): HTMLElement {
  const card = board.cards.find(({ id }) => id === cardId);
  const blockers = card && blockersOf(board, card);
  if (card === undefined || blockers === undefined) {
    throw new Error(`Expected a locked card ${cardId}.`);
  }
  render(<LockMark card={card} blockers={blockers} />);
  return screen.getByRole("button", { name: `Locked: what blocks "${card.title}"` });
}

function itemTexts(popover: HTMLElement): (string | null)[] {
  return within(popover)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

describe("LockMark", () => {
  it("lists the cards that block it while the pointer is over it", async () => {
    const lock = renderLockOf("api");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.mouseEnter(lock);
    fireEvent.mouseMove(lock);
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(itemTexts(popover)).toEqual(["Set up the repositoryTo do"]);
    expect(within(popover).queryByText(/Enough to unlock it/)).toBeNull();

    fireEvent.mouseLeave(lock);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens when pressed, and says what is enough when not every card is needed", async () => {
    fireEvent.click(renderLockOf("launch"));

    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(itemTexts(popover)).toEqual(["Write the docsTo do", "Build the APIIn progress"]);
    expect(
      within(popover).getByText("Enough to unlock it: Write the docs or Build the API."),
    ).toBeDefined();
  });

  it("keeps a double click in the list from reaching the card", async () => {
    const board = fixtureBoard();
    const card = board.cards.find(({ id }) => id === "api");
    const blockers = card && blockersOf(board, card);
    if (card === undefined || blockers === undefined) {
      throw new Error("Expected a locked card.");
    }
    const editCard = vi.fn();
    render(
      // biome-ignore lint/a11y/noStaticElementInteractions: stands in for the card.
      <div onDoubleClick={editCard}>
        <LockMark card={card} blockers={blockers} />
      </div>,
    );

    fireEvent.click(screen.getByRole("button"));
    fireEvent.doubleClick(await screen.findByText("Set up the repository"));
    expect(editCard).not.toHaveBeenCalled();
  });
});

describe("LockMark on a board", () => {
  /** "launch" beside the two cards that block it, laid out since jsdom doesn't. */
  function renderBoard(): void {
    const boxes: Record<string, DOMRect> = {
      docs: new DOMRect(0, 0, 200, 60),
      api: new DOMRect(0, 100, 200, 60),
      launch: new DOMRect(0, 200, 200, 60),
      "popover-content": new DOMRect(240, 200, 288, 100),
    };
    const screenBox = new DOMRect(0, 0, 1000, 800);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const { cardId, slot } = (this as HTMLElement).dataset;
      return boxes[cardId ?? slot ?? ""] ?? screenBox;
    });
    onTestFinished(() => {
      vi.restoreAllMocks();
    });

    const board = fixtureBoard();
    render(
      <div {...BOARD_VIEW_MARK}>
        {["docs", "api", "launch"].map((cardId) => {
          const card = board.cards.find(({ id }) => id === cardId);
          const blockers = card && blockersOf(board, card);
          return (
            <div key={cardId} {...cardMark(cardId)}>
              {card && blockers && <LockMark card={card} blockers={blockers} />}
            </div>
          );
        })}
      </div>,
    );
  }

  function lines(): (string | null)[] {
    return [...document.querySelectorAll("[data-line-to]")].map((line) => line.getAttribute("d"));
  }

  it("draws a line from the list to each card that blocks it, while the list is open", async () => {
    renderBoard();
    const lock = screen.getByRole("button", { name: 'Locked: what blocks "Launch"' });
    expect(lines()).toEqual([]);

    fireEvent.click(lock);
    await screen.findByRole("dialog", { name: "Blocked by" });
    await waitFor(() => expect(lines()).toHaveLength(2));
    // From the list's left side to the middle of each card's right one.
    await waitFor(() => {
      expect(lines()[0]).toMatch(/^M 240 .*, 200 30$/);
      expect(lines()[1]).toMatch(/^M 240 .*, 200 130$/);
    });

    fireEvent.click(lock);
    await waitFor(() => expect(lines()).toEqual([]));
  });
});
