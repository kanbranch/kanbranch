import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { preferencesQuery } from "@/api/queries";
import { DRAG_INSTRUCTIONS } from "@/components/drag-announcements";
import { type AccountPreference, preferenceValue } from "@/preferences/preferences";
import { NO_TAG_FILTER, type TagFilter } from "@/tags/tags";
import { type FakeApi, fakeApi, stubFetch } from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { CardActionsProvider } from "./card-actions";
import { KanbanView } from "./kanban-view";

const parseMarkdown = vi.hoisted(() => vi.fn());
vi.mock("react-markdown", async (importOriginal) => {
  const { default: ReactMarkdown } = await importOriginal<typeof import("react-markdown")>();
  return {
    default: (props: ComponentProps<typeof ReactMarkdown>) => {
      parseMarkdown(props.children);
      return <ReactMarkdown {...props} />;
    },
  };
});

/** Renders the kanban of `board`, with `api` keeping the viewer's preferences. */
function renderBoard(
  board = fixtureBoard(),
  tagFilter: TagFilter = NO_TAG_FILTER,
  api: FakeApi = fakeApi(),
): void {
  stubFetch(api);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(preferencesQuery().queryKey, { items: [...api.preferences] });
  render(
    <QueryClientProvider client={queryClient}>
      <CardActionsProvider actions={{ editCard: () => {} }}>
        <KanbanView board={board} tagFilter={tagFilter} onEditColumn={() => {}} />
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

const WIDTHS: AccountPreference = {
  owner: { kind: "board", boardId: "board" },
  name: "column-widths",
};
const SORTS_KEY = "kanbranch-lane-sorts-board";

/** The fixture with its To do cards made on these days of December 2026: repo, launch, docs. */
function datedBoard() {
  const days: Record<string, number> = { repo: 1, launch: 2, docs: 3 };
  const board = fixtureBoard();
  const cards = board.cards.map((card) => {
    const day = days[card.id];
    return day === undefined ? card : { ...card, createdAt: `2026-12-0${day}T10:00:00.000Z` };
  });
  return { ...board, cards };
}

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

  it("doesn't parse the descriptions again when cards change their order", async () => {
    const board = datedBoard();
    for (const card of board.cards) {
      card.description = `About ${card.title}`;
    }
    renderBoard(board);
    parseMarkdown.mockClear();

    fireEvent.click(screen.getByRole("button", { name: "Sort column To do: Custom order" }));
    const menu = await screen.findByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Creation date" }));

    expect(cardTitles("To do")).toEqual(["Write the docs", "Launch", "Set up the repository"]);
    expect(parseMarkdown).not.toHaveBeenCalled();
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

  it("resizes a column with the keyboard and keeps it on the account for the board", async () => {
    const api = fakeApi();
    renderBoard(fixtureBoard(), NO_TAG_FILTER, api);
    const todo = lane("To do");
    todo.getBoundingClientRect = () => ({ width: 288 }) as DOMRect;
    const edge = within(todo).getByRole("separator", { name: "Width of column To do" });

    fireEvent.keyDown(edge, { key: "ArrowRight" });

    expect(todo.style.getPropertyValue("--lane-width")).toBe("304px");
    expect(edge.getAttribute("aria-valuenow")).toBe("304");
    await waitFor(() => expect(preferenceValue(api.preferences, WIDTHS)).toBe('{"todo":304}'));
  });

  it("opens with the widths kept for the board, and resets one on a double click", async () => {
    const api = fakeApi();
    api.preferences.push({
      name: "column-widths",
      workspaceId: "workspace",
      boardId: "board",
      value: JSON.stringify({ todo: 400, done: 320 }),
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderBoard(fixtureBoard(), NO_TAG_FILTER, api);
    expect(lane("To do").style.getPropertyValue("--lane-width")).toBe("400px");

    fireEvent.doubleClick(screen.getByRole("separator", { name: "Width of column To do" }));

    expect(lane("To do").style.getPropertyValue("--lane-width")).toBe("");
    expect(lane("Done").style.getPropertyValue("--lane-width")).toBe("320px");
    await waitFor(() => expect(preferenceValue(api.preferences, WIDTHS)).toBe('{"done":320}'));
  });

  it("opens with the widths this browser kept before, while the account has none", () => {
    localStorage.setItem("kanbranch-lane-widths-board", JSON.stringify({ todo: 400 }));
    renderBoard();

    expect(lane("To do").style.getPropertyValue("--lane-width")).toBe("400px");
  });

  it("doesn't let a press on a column's edge drag selected text, which would end the resize", () => {
    renderBoard();
    const edge = screen.getByRole("separator", { name: "Width of column To do" });

    expect(fireEvent.dragStart(edge)).toBe(false);
  });

  it("shows a card pressed in a lock's list: in sight, focused and outlined", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => {
      scrollIntoView.mockRestore();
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

  it("sorts a column for the viewer, and remembers it for the board", async () => {
    renderBoard(datedBoard());

    fireEvent.click(screen.getByRole("button", { name: "Sort column To do: Custom order" }));
    const menu = await screen.findByRole("menu");
    const choices = within(menu)
      .getAllByRole("menuitemradio")
      .map((item) => item.textContent);
    expect(choices).toEqual([
      "Creation date",
      "Modification date",
      "Priority",
      "Complexity",
      "Priority and complexity",
      "Custom order",
      "Ascending",
      "Descending",
    ]);
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Creation date" }));

    expect(cardTitles("To do")).toEqual(["Write the docs", "Launch", "Set up the repository"]);
    const sortButton = screen.getByRole("button", {
      name: "Sort column To do: Creation date, descending",
    });
    expect(sortButton.textContent).toBe("Created ↓");
    expect(JSON.parse(localStorage.getItem(SORTS_KEY) ?? "")).toEqual({ todo: "created-desc" });

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Ascending" }));
    expect(cardTitles("To do")).toEqual(["Set up the repository", "Launch", "Write the docs"]);
    expect(cardTitles("In progress")).toEqual(["Build the API"]);

    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Custom order" }));
    expect(cardTitles("To do")).toEqual(["Set up the repository", "Write the docs", "Launch"]);
    expect(localStorage.getItem(SORTS_KEY)).toBe("{}");
  });

  it("opens with the sorts kept for the board", () => {
    localStorage.setItem(SORTS_KEY, JSON.stringify({ todo: "created-desc" }));
    renderBoard(datedBoard());

    expect(cardTitles("To do")).toEqual(["Write the docs", "Launch", "Set up the repository"]);
    expect(
      screen.getByRole("button", { name: "Sort column To do: Creation date, descending" }),
    ).toBeDefined();
  });
});
