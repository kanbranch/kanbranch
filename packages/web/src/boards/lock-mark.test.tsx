import type { BoardDetail } from "@kanbranch/api-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { BOARD_VIEW_MARK, cardMark } from "./blocker-lines";
import { BlockerLinksProvider, useIsBlockingLink } from "./blocker-links";
import { fixtureBoard } from "./board-fixture";
import { blockersOf } from "./board-lanes";
import { CardActionsProvider } from "./card-actions";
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

/** Waits longer than a pointer may stray before an open list closes. */
function afterStraying(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 300));
}

function itemTexts(popover: HTMLElement): (string | null)[] {
  return within(popover)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
}

describe("LockMark", () => {
  it("lists the cards that block it while the pointer is over it or the list", async () => {
    const lock = renderLockOf("api");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.mouseEnter(lock);
    fireEvent.mouseMove(lock);
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(itemTexts(popover)).toEqual(["#3Set up the repositoryTo do"]);
    expect(within(popover).queryByText(/Enough to unlock it/)).toBeNull();
    expect(lock.hasAttribute("data-pinned")).toBe(false);

    fireEvent.mouseLeave(lock);
    fireEvent.pointerMove(popover);
    await afterStraying();
    expect(screen.getByRole("dialog")).toBe(popover);

    fireEvent.pointerMove(document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("stays open after a press, showing the lock pressed, until the lock is pressed again", async () => {
    const lock = renderLockOf("api");

    fireEvent.click(lock);
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(lock.hasAttribute("data-pinned")).toBe(true);
    fireEvent.pointerMove(document.body);
    await afterStraying();
    expect(screen.getByRole("dialog")).toBe(popover);

    fireEvent.click(lock);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(lock.hasAttribute("data-pinned")).toBe(false);
  });

  it("opens when pressed, and says what is enough when not every card is needed", async () => {
    fireEvent.click(renderLockOf("launch"));

    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(itemTexts(popover)).toEqual(["#4Write the docsTo do", "#2Build the APIIn progress"]);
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

  it("only names the cards outside a board view, which has no way to show them", async () => {
    fireEvent.click(renderLockOf("launch"));

    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    expect(within(popover).queryAllByRole("button")).toEqual([]);
  });
});

/** Says whether the link from the card `from` to "launch" is highlighted. */
function LinkToLaunch({ from }: { from: string }) {
  return <i data-testid={from}>{useIsBlockingLink(from, "launch") ? "blocking" : ""}</i>;
}

describe("LockMark on a board", () => {
  /**
   * "launch" beside the two cards that block it, laid out since jsdom doesn't, in a board view
   * that shows cards with `showCard`, inside what `around` puts around it.
   */
  function renderBoard(
    showCard: (cardId: string) => void = () => {},
    around: (view: ReactNode) => ReactNode = (view) => view,
  ): void {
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
      <CardActionsProvider actions={{ editCard: () => {}, showCard }}>
        {around(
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
        )}
      </CardActionsProvider>,
    );
  }

  function beam(): (string | null)[] {
    const shade = document.querySelector("[data-beam=card]");
    const band = document.querySelector("[data-beam=band]");
    return [
      ...["x", "y", "width", "height"].map((name) => shade?.getAttribute(name) ?? null),
      band?.getAttribute("d") ?? null,
    ];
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

  it("highlights the links and the card pointed at in a view that draws links", async () => {
    renderBoard(undefined, (board) => (
      <BlockerLinksProvider>
        {board}
        <LinkToLaunch from="docs" />
        <LinkToLaunch from="other" />
      </BlockerLinksProvider>
    ));
    const lock = screen.getByRole("button", { name: 'Locked: what blocks "Launch"' });
    const api = document.querySelector("[data-card-id=api]");

    fireEvent.click(lock);
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    await waitFor(() => expect(screen.getByTestId("docs").textContent).toBe("blocking"));
    expect(screen.getByTestId("other").textContent).toBe("");
    expect(lines()).toEqual([]);

    const row = within(popover).getByRole("button", { name: /Build the API/ });
    fireEvent.pointerEnter(row);
    expect(api?.hasAttribute("data-pointed")).toBe(true);
    fireEvent.pointerLeave(row);
    expect(api?.hasAttribute("data-pointed")).toBe(false);

    fireEvent.click(lock);
    await waitFor(() => expect(screen.getByTestId("docs").textContent).toBe(""));
  });

  it("shades the locked card and a band from it to the list, behind the lines", async () => {
    renderBoard();
    fireEvent.click(screen.getByRole("button", { name: 'Locked: what blocks "Launch"' }));

    // The card, 200 to 260 high, with 4px around it, and a band from its right side to the
    // list's left one, 200 to 300.
    await waitFor(() =>
      expect(beam()).toEqual([
        "-4",
        "196",
        "208",
        "68",
        "M 200 196 C 222 196, 222 200, 240 200 L 240 300 C 222 300, 222 264, 200 264 Z",
      ]),
    );
    const svg = document.querySelector("[data-slot=blocker-lines]");
    expect(svg?.querySelector("g, path")?.getAttribute("data-slot")).toBe("blocker-beam");
  });

  it("stays open on hover while the pointer is on the locked card", async () => {
    renderBoard();
    const lock = screen.getByRole("button", { name: 'Locked: what blocks "Launch"' });
    fireEvent.mouseEnter(lock);
    fireEvent.mouseMove(lock);
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });

    fireEvent.mouseLeave(lock);
    fireEvent.pointerMove(lock.closest("[data-card-id]") ?? lock);
    await afterStraying();
    expect(screen.getByRole("dialog")).toBe(popover);

    fireEvent.pointerMove(document.querySelector("[data-card-id=docs]") ?? document.body);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes and shows the card pressed in its list", async () => {
    const showCard = vi.fn();
    renderBoard(showCard);
    fireEvent.click(screen.getByRole("button", { name: 'Locked: what blocks "Launch"' }));

    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    fireEvent.click(within(popover).getByRole("button", { name: /Build the API/ }));

    expect(showCard).toHaveBeenCalledWith("api");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
