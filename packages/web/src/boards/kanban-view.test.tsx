import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { DRAG_INSTRUCTIONS } from "@/components/drag-announcements";
import { fixtureBoard } from "./board-fixture";
import { CardActionsProvider } from "./card-actions";
import { KanbanView } from "./kanban-view";

function renderBoard(board = fixtureBoard()): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CardActionsProvider actions={{ editCard: () => {} }}>
        <KanbanView board={board} />
      </CardActionsProvider>
    </QueryClientProvider>,
  );
}

function lane(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

function cardTitles(laneName: string): (string | null | undefined)[] {
  return within(lane(laneName))
    .queryAllByRole("listitem")
    .map((item) => item.querySelector('[data-slot="card-title"]')?.textContent);
}

const WIDTHS_KEY = "kanbranch-lane-widths-board";

afterEach(() => {
  localStorage.clear();
});

describe("KanbanView", () => {
  it("shows each column with its cards in order", () => {
    renderBoard();

    const columnNames = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(columnNames).toEqual(["To do", "In progress", "Done", "Archive"]);
    expect(cardTitles("To do")).toEqual(["Set up the repository", "Write the docs", "Launch"]);
    expect(cardTitles("In progress")).toEqual(["Build the API"]);
    expect(cardTitles("Archive")).toEqual([]);
  });

  it("names each column in full on hover, where a long name ends in an ellipsis", () => {
    renderBoard();

    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.title);
    expect(titles).toEqual(["To do", "In progress", "Done", "Archive"]);
  });

  it("makes every card draggable, keyboard included", async () => {
    renderBoard();

    for (const item of screen.getAllByRole("listitem")) {
      const card = item.querySelector('[data-slot="card"]');
      // dnd-kit sets these attributes in a batch after the first render.
      await waitFor(() => expect(card?.getAttribute("tabindex")).toBe("0"));
      expect(card?.getAttribute("aria-roledescription")).toBe("draggable");
      const instructions = document.getElementById(card?.getAttribute("aria-describedby") ?? "");
      expect(instructions?.textContent).toBe(DRAG_INSTRUCTIONS);
    }
  });

  it("starts each card's description as one paragraph, keeping its inline formatting", () => {
    const board = fixtureBoard();
    const docs = board.cards.find(({ id }) => id === "docs");
    if (docs === undefined) throw new Error("No docs card.");
    docs.description = "## Guide\n\n- **Install** it\n- [Read](https://example.com) on";
    renderBoard(board);

    const card = within(lane("To do")).getAllByRole("listitem")[1];
    if (card === undefined) throw new Error("No second card.");
    expect(within(card).getByText("Install").tagName).toBe("STRONG");
    expect(within(card).queryByRole("heading", { level: 2 })).toBeNull();
    expect(within(card).queryByRole("link")).toBeNull();
    expect(card.querySelector(".markdown-preview")?.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Guide Install it Read on",
    );
  });

  it("marks locked cards and names what they wait on", () => {
    renderBoard();

    const launch = within(lane("To do")).getAllByRole("listitem")[2];
    if (launch === undefined) throw new Error("Expected a third card in To do.");
    expect(within(launch).getByText("Locked")).toBeDefined();
    expect(within(launch).getByText("Waiting on Write the docs or Build the API")).toBeDefined();

    const docs = within(lane("To do")).getAllByRole("listitem")[1];
    if (docs === undefined) throw new Error("Expected a second card in To do.");
    expect(within(docs).queryByText("Locked")).toBeNull();
    expect(within(docs).getByText("User guide.")).toBeDefined();
  });

  it("resizes a column with the keyboard and remembers it for the board", () => {
    renderBoard();
    const todo = lane("To do");
    todo.getBoundingClientRect = () => ({ width: 288 }) as DOMRect;
    const edge = within(todo).getByRole("separator", { name: "Width of column To do" });

    fireEvent.keyDown(edge, { key: "ArrowRight" });

    expect(todo.style.getPropertyValue("--lane-width")).toBe("304px");
    expect(edge.getAttribute("aria-valuenow")).toBe("304");
    expect(JSON.parse(localStorage.getItem(WIDTHS_KEY) ?? "")).toEqual({ todo: 304 });
  });

  it("opens with the widths kept for the board, and resets one on a double click", () => {
    localStorage.setItem(WIDTHS_KEY, JSON.stringify({ todo: 400, done: 320 }));
    renderBoard();
    expect(lane("To do").style.getPropertyValue("--lane-width")).toBe("400px");

    fireEvent.doubleClick(screen.getByRole("separator", { name: "Width of column To do" }));

    expect(lane("To do").style.getPropertyValue("--lane-width")).toBe("");
    expect(lane("Done").style.getPropertyValue("--lane-width")).toBe("320px");
    expect(JSON.parse(localStorage.getItem(WIDTHS_KEY) ?? "")).toEqual({ done: 320 });
  });

  it("doesn't let a press on a column's edge drag selected text, which would end the resize", () => {
    renderBoard();
    const edge = screen.getByRole("separator", { name: "Width of column To do" });

    expect(fireEvent.dragStart(edge)).toBe(false);
  });

  it("shows a card pressed in a lock's list: in sight, focused and outlined", async () => {
    // jsdom has no layout, so no scrolling either.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    });
    renderBoard();

    fireEvent.click(screen.getByRole("button", { name: 'Locked: what blocks "Launch"' }));
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    fireEvent.click(within(popover).getByRole("button", { name: /Build the API/ }));

    const card = within(lane("In progress")).getByText("Build the API").closest("[data-card-id]");
    expect(scrollIntoView.mock.contexts).toEqual([card]);
    expect(document.activeElement).toBe(card);
    expect(card?.hasAttribute("data-shown")).toBe(true);
  });
});
