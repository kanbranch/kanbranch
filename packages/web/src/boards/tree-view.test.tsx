import type { BoardDetail, Card } from "@kanbranch/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { NO_TAG_FILTER } from "@/tags/tags";
import {
  choose,
  type FakeApi,
  fakeApi,
  json,
  renderApp,
  stubFetch,
  stubReactFlowApis,
} from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { CardActionsProvider } from "./card-actions";
import { NO_HIDDEN_COLUMNS } from "./hidden-columns";
import { TreeView } from "./tree-view";

function renderTree(board = fixtureBoard()): HTMLElement {
  stubReactFlowApis();
  // The tree waits for the viewer's preferences, which say how they arrange it.
  stubFetch(fakeApi());
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <CardActionsProvider actions={{ editCard: () => {} }}>
        <TreeView board={board} tagFilter={NO_TAG_FILTER} hidden={NO_HIDDEN_COLUMNS} />
      </CardActionsProvider>
    </QueryClientProvider>,
  );
  return container;
}

/** A fake API serving the fixture board, which new cards join. */
function apiFor(board: BoardDetail): FakeApi {
  let created = 0;
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("POST /api/v1/boards/board/cards", (body) => {
      const { columnId, title } = body as Pick<Card, "columnId" | "title">;
      created += 1;
      const card: Card = {
        id: `new-${created}`,
        number: board.cards.length + 1,
        boardId: board.id,
        columnId,
        title,
        description: "",
        position: `z${created}`,
        arrivedAt: board.createdAt,
        unlockCondition: null,
        locked: false,
        revision: `revision-new-${created}`,
        priorityId: null,
        complexityId: null,
        tagIds: [],
        treeSpot: null,
        createdBy: null,
        updatedBy: null,
        createdAt: board.createdAt,
        updatedAt: board.createdAt,
      };
      board.cards.push(card);
      return json(card, 201);
    });
}

describe("TreeView", () => {
  it("shows every card once the layout is ready, locked ones marked", async () => {
    renderTree();

    expect(await screen.findByText("Write the spec")).toBeDefined();
    for (const title of ["Build the API", "Set up the repository", "Write the docs", "Launch"]) {
      expect(screen.getByText(title)).toBeDefined();
    }
    expect(screen.getAllByText("Locked")).toHaveLength(2);
  });

  it("shows the levels a card is rated with on its node, in their colors", async () => {
    const board = fixtureBoard();
    board.cards = board.cards.map((card) =>
      card.id === "docs" ? { ...card, priorityId: "urgent", complexityId: "xl" } : card,
    );
    renderTree(board);

    const node = (await screen.findByText("Write the docs")).closest<HTMLElement>("[data-card-id]");
    if (node === null) throw new Error("The docs card has no node.");
    expect(
      within(node)
        .getAllByRole("listitem")
        .map((chip) => chip.textContent),
    ).toEqual(["Priority: Urgent", "Complexity: XL"]);
    const icons = within(node)
      .getAllByRole("listitem")
      .map((chip) => chip.querySelector("svg")?.getAttribute("class"));
    expect(icons[0]).toContain("text-level-red");
    expect(icons[1]).toContain("text-level-gray");
  });

  it("explains how to use it until the viewer closes the help, for good", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board/tree", api);

    const help = await screen.findByRole("complementary", { name: "How to use the tree" });
    expect(help.textContent).toMatch(/^Left mouse button: Drag a card to move it/);
    fireEvent.click(within(help).getByRole("button", { name: "Close help" }));

    expect(screen.queryByRole("complementary", { name: "How to use the tree" })).toBeNull();
    await waitFor(() =>
      expect(api.sent("PUT")).toEqual([
        expect.objectContaining({
          path: "/api/v1/preferences/tree-help-closed",
          body: { value: "true" },
        }),
      ]),
    );
  });

  it("leaves the help out for accounts that closed it", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    api.preferences.push({
      name: "tree-help-closed",
      workspaceId: null,
      boardId: null,
      value: "true",
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderApp("/boards/board/tree", api);

    expect(await screen.findByText("Write the spec")).toBeDefined();
    expect(screen.queryByRole("complementary", { name: "How to use the tree" })).toBeNull();
  });
});

describe("arranging the tree", () => {
  /** The names of the lanes the tree shows, top to bottom. */
  function laneNames(): (string | null)[] {
    return screen
      .queryAllByRole("region", { name: /^Lane / })
      .map((lane) => lane.getAttribute("aria-label"));
  }

  it("puts the cards in lanes from its menu, which the viewer's account keeps", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board/tree", api);

    fireEvent.click(await screen.findByRole("button", { name: "Arrange cards: Custom" }));
    const menu = await screen.findByRole("menu");
    const choices = (title: string) =>
      within(within(menu).getByRole("group", { name: title })).getAllByRole("menuitemradio");
    expect(choices("Arrange by").map((item) => item.textContent)).toEqual([
      "Custom",
      "Links",
      "Columns",
      "Categories",
      "Tags",
      "Priority",
      "Complexity",
    ]);
    // The viewer's own arrangement has no order.
    for (const choice of [...choices("Order by"), ...choices("Order")]) {
      expect(choice.getAttribute("aria-disabled")).toBe("true");
    }
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Categories" }));

    await waitFor(() =>
      expect(laneNames()).toEqual(["Lane Not started", "Lane In progress", "Lane Done"]),
    );
    expect(screen.getByRole("button", { name: "Arrange cards: Lanes by category" })).toBeDefined();
    await waitFor(() =>
      expect(api.sent("PUT")).toEqual([
        expect.objectContaining({
          path: "/api/v1/boards/board/preferences/tree-arrangement",
          body: { value: "lanes-by-category" },
        }),
      ]),
    );
  });

  it("shows the tree as the viewer last arranged it, with lanes only for columns with cards", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    api.preferences.push({
      name: "tree-arrangement",
      workspaceId: "workspace",
      boardId: "board",
      value: "lanes-by-column",
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderApp("/boards/board/tree", api);

    await waitFor(() =>
      expect(laneNames()).toEqual(["Lane To do", "Lane In progress", "Lane Done"]),
    );
  });

  it("orders the cards of an automatic arrangement from its menu", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    api.preferences.push({
      name: "tree-arrangement",
      workspaceId: "workspace",
      boardId: "board",
      value: "links",
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderApp("/boards/board/tree", api);

    fireEvent.click(await screen.findByRole("button", { name: "Arrange cards: By links" }));
    const menu = await screen.findByRole("menu");
    const orderBy = within(menu).getByRole("group", { name: "Order by" });
    expect(within(orderBy).getByRole("menuitemradio", { name: "Links" })).toHaveProperty(
      "ariaChecked",
      "true",
    );
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Creation date" }));

    expect(
      await screen.findByRole("button", {
        name: "Arrange cards: By links, creation date, descending",
      }),
    ).toBeDefined();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Tags" }));
    expect(
      await screen.findByRole("button", {
        name: "Arrange cards: Lanes by tag, creation date, descending",
      }),
    ).toBeDefined();
    await waitFor(() =>
      expect(api.sent("PUT").map(({ body }) => body)).toEqual([
        { value: "links:created-desc" },
        { value: "lanes-by-tag:created-desc" },
      ]),
    );
  });

  it("puts cards with the same tags in a lane named after them", async () => {
    stubReactFlowApis();
    const board = fixtureBoard();
    const api = apiFor({
      ...board,
      cards: board.cards.map((card) =>
        card.id === "spec" || card.id === "docs" ? { ...card, tagIds: ["ui", "bug"] } : card,
      ),
    });
    api.preferences.push({
      name: "tree-arrangement",
      workspaceId: "workspace",
      boardId: "board",
      value: "lanes-by-tag",
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderApp("/boards/board/tree", api);

    await waitFor(() => expect(laneNames()).toEqual(["Lane bug, UI", "Lane No tags"]));
  });
});

describe("showing cards in the tree", () => {
  it("focuses and outlines a card pressed in a lock's list", async () => {
    renderTree();

    fireEvent.click(await screen.findByRole("button", { name: 'Locked: what blocks "Launch"' }));
    const popover = await screen.findByRole("dialog", { name: "Blocked by" });
    fireEvent.click(within(popover).getByRole("button", { name: /Build the API/ }));

    const card = screen.getByText("Build the API").closest<HTMLElement>("[data-card-id]");
    expect(card?.hasAttribute("data-shown")).toBe(true);
    expect(document.activeElement).toBe(card?.closest(".react-flow__node"));
  });
});

describe("editing cards in the tree", () => {
  it("shows the card's number and opens its dialog on a double click", async () => {
    stubReactFlowApis();
    renderApp("/boards/board/tree", apiFor(fixtureBoard()));

    const title = await screen.findByText("Write the docs");
    const node = title.closest<HTMLElement>("[data-card-id]");
    if (node === null) throw new Error("The title is not on a card.");
    expect(within(node).getByText("#4")).toBeDefined();
    fireEvent.doubleClick(title);

    expect(await screen.findByRole("dialog", { name: "#4 Write the docs" })).toBeDefined();
  });
});

describe("searching the tree", () => {
  it("goes through the matches as the tree reads, fading the other cards", async () => {
    stubReactFlowApis();
    renderApp("/boards/board/tree?q=write", apiFor(fixtureBoard()));

    const searchMarkOf = (title: string) =>
      screen.getByText(title).closest("[data-card-id]")?.getAttribute("data-search");
    await waitFor(() => expect(searchMarkOf("Write the spec")).toBe("current"));
    expect(searchMarkOf("Write the docs")).toBe("match");
    expect(searchMarkOf("Launch")).toBe("other");

    fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search cards" }), { key: "Enter" });
    expect(searchMarkOf("Write the docs")).toBe("current");
  });

  it("fades the cards without the tags its filter keeps", async () => {
    stubReactFlowApis();
    const board = fixtureBoard();
    const tagged = {
      ...board,
      cards: board.cards.map((card) => (card.id === "docs" ? { ...card, tagIds: ["ui"] } : card)),
    };
    renderApp("/boards/board/tree?tags=UI", apiFor(tagged));

    const searchMarkOf = (title: string) =>
      screen.getByText(title).closest("[data-card-id]")?.getAttribute("data-search");
    await waitFor(() => expect(searchMarkOf("Write the docs")).toBe("match"));
    expect(searchMarkOf("Launch")).toBe("other");
    expect(screen.queryByRole("button", { name: "Next match" })).toBeNull();
  });
});

describe("hiding columns in the tree", () => {
  /** Keeps on the account that the tree of the fixture board hides `columnIds`, as `look` says. */
  function hiding(api: FakeApi, columnIds: readonly string[], look: "faint" | "gone"): void {
    const updatedAt = "2026-12-06T10:00:00.000Z";
    api.preferences.push(
      {
        name: "tree-hidden-columns",
        workspaceId: "workspace",
        boardId: "board",
        value: JSON.stringify(columnIds),
        updatedAt,
      },
      { name: "tree-hidden-cards", workspaceId: null, boardId: null, value: look, updatedAt },
    );
  }

  const searchMarkOf = (title: string) =>
    screen.getByText(title).closest("[data-card-id]")?.getAttribute("data-search");

  it("fades the cards of the columns its menu hides, which the viewer's account keeps", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board/tree", api);

    fireEvent.click(await screen.findByRole("button", { name: "Hide columns in the tree" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitemcheckbox")
        .map((item) => item.textContent),
    ).toEqual(["To do", "In progress", "Done", "Archive"]);
    fireEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Done" }));

    await waitFor(() => expect(searchMarkOf("Write the spec")).toBe("other"));
    expect(searchMarkOf("Write the docs")).toBe("match");
    expect(screen.getByRole("button", { name: "1 column hidden in the tree" })).toBeDefined();
    await waitFor(() =>
      expect(api.sent("PUT")).toEqual([
        expect.objectContaining({
          path: "/api/v1/boards/board/preferences/tree-hidden-columns",
          body: { value: '["done"]' },
        }),
      ]),
    );
  });

  it("leaves those cards out when the account says so, and searches the others", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    hiding(api, ["done"], "gone");
    renderApp("/boards/board/tree?q=write", api);

    await waitFor(() => expect(searchMarkOf("Write the docs")).toBe("current"));
    expect(screen.queryByText("Write the spec")).toBeNull();
    expect(searchMarkOf("Launch")).toBe("other");
  });

  it("opens the window of a card it leaves out instead of showing it", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    hiding(api, ["todo"], "gone");
    renderApp("/boards/board/tree", api);

    fireEvent.click(
      await screen.findByRole("button", { name: 'Locked: what blocks "Build the API"' }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /Set up the repository/ }));

    expect(await screen.findByRole("dialog", { name: "#3 Set up the repository" })).toBeDefined();
  });

  it("adds cards to a column it shows, and says when it leaves out a new card", async () => {
    stubReactFlowApis();
    const info = vi.spyOn(toast, "info");
    const api = apiFor(fixtureBoard());
    hiding(api, ["todo"], "gone");
    renderApp("/boards/board/tree", api);

    fireEvent.click(await screen.findByRole("button", { name: "Add card" }));
    const form = screen.getByRole("group", { name: "New card" });
    const column = within(form).getByRole("combobox", { name: "Column" });
    expect(within(column).getByText("In progress")).toBeDefined();
    await choose(column, "To doHidden", "To do");
    const title = within(form).getByRole("textbox", { name: "Title" });
    fireEvent.change(title, { target: { value: "Write the tests" } });
    fireEvent.submit(title);

    await waitFor(() =>
      expect(info).toHaveBeenCalledWith('Added "Write the tests" to To do, which the tree hides.'),
    );
    expect(api.sent("POST").map(({ body }) => body)).toEqual([
      { columnId: "todo", title: "Write the tests" },
    ]);
    expect(screen.queryByText("Write the tests")).toBeNull();
  });

  it("is in the tree's bar only", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    expect(await screen.findByText("Write the spec")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Hide columns in the tree" })).toBeNull();
  });
});

describe("adding cards in the tree", () => {
  it("adds to the first not-started column unless another is chosen", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board/tree", api);

    fireEvent.click(await screen.findByRole("button", { name: "Add card" }));
    const form = screen.getByRole("group", { name: "New card" });
    const column = within(form).getByRole("combobox", { name: "Column" });
    const title = within(form).getByRole("textbox", { name: "Title" });
    expect(within(column).getByText("To do")).toBeDefined();
    expect(document.activeElement).toBe(title);

    fireEvent.change(title, { target: { value: "Write the tests" } });
    fireEvent.submit(title);
    await waitFor(() => expect(title).toHaveProperty("value", ""));
    await choose(column, "In progress");
    fireEvent.change(title, { target: { value: "Review the API" } });
    fireEvent.submit(title);
    expect(await screen.findByText("Review the API")).toBeDefined();
    expect(await screen.findByText("Write the tests")).toBeDefined();
    fireEvent.keyDown(title, { key: "Escape" });

    expect(api.sent("POST").map(({ body }) => body)).toEqual([
      { columnId: "todo", title: "Write the tests" },
      { columnId: "doing", title: "Review the API" },
    ]);
    expect(screen.queryByRole("group", { name: "New card" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add card" }));
  });

  it("outlines a new card once it is laid out, leaving the focus in the form", async () => {
    stubReactFlowApis();
    renderApp("/boards/board/tree", apiFor(fixtureBoard()));

    fireEvent.click(await screen.findByRole("button", { name: "Add card" }));
    const title = screen.getByRole("textbox", { name: "Title" });
    fireEvent.change(title, { target: { value: "Write the tests" } });
    fireEvent.submit(title);

    await waitFor(() => {
      const card = screen.getByText("Write the tests").closest("[data-card-id]");
      expect(card?.getAttribute("data-card-id")).toBe("new-1");
      expect(card?.hasAttribute("data-shown")).toBe(true);
    });
    expect(document.activeElement).toBe(title);
  });
});
