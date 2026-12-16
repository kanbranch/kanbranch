import type { BoardDetail } from "@kanbranch/api-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
