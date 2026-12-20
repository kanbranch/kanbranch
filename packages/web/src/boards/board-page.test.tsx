import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import { fixtureBoard, fixtureBoardSummary } from "./board-fixture";

describe("BoardPage", () => {
  it("shows the path to the board, which leads back to its workspace", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoardSummary()] }))
      .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    const router = renderApp("/boards/board", api);

    const title = await screen.findByRole("heading", { name: "Launch plan", level: 1 });
    const path = title.parentElement as HTMLElement;
    const workspace = await within(path).findByRole("link", { name: "Acme" });
    expect(path.textContent).toBe("Acme/Launch plan");
    const views = within(screen.getByRole("navigation", { name: "Board views" }));
    expect(views.getByRole("link", { name: "Kanban" }).getAttribute("aria-current")).toBe("page");
    expect(views.getByRole("link", { name: "Tree" }).getAttribute("aria-current")).toBeNull();

    fireEvent.click(workspace);
    expect(await screen.findByRole("heading", { name: "Boards", level: 2 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
  });

  describe("search", () => {
    function boardApi() {
      return fakeApi()
        .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
        .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    }

    /** What the search field says about its matches. */
    function statusBeside(field: HTMLElement): string | null {
      return within(field.parentElement as HTMLElement).getByRole("status").textContent;
    }

    function searchMarkOf(title: string): string | null {
      const card = screen.getByText(title).closest("[data-card-id]");
      return card?.getAttribute("data-search") ?? null;
    }

    it("opens on Ctrl+F, fades the cards it doesn't find and goes from match to match", async () => {
      const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
      onTestFinished(() => scrollIntoView.mockRestore());
      const router = renderApp("/boards/board", boardApi());
      await screen.findByText("Write the docs");

      fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
      const field = await screen.findByRole("searchbox", { name: "Search cards" });
      expect(document.activeElement).toBe(field);

      fireEvent.change(field, { target: { value: "WRITE" } });
      await waitFor(() => expect(router.state.location.search).toEqual({ q: "WRITE" }));
      // The kanban shows "Write the docs" in To do before "Write the spec" in Done.
      expect(statusBeside(field)).toBe("1 of 2");
      expect(searchMarkOf("Write the docs")).toBe("current");
      expect(searchMarkOf("Write the spec")).toBe("match");
      expect(searchMarkOf("Set up the repository")).toBe("other");
      const docs = screen.getByText("Write the docs").closest("[data-card-id]");
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(docs);

      fireEvent.keyDown(field, { key: "Enter" });
      expect(statusBeside(field)).toBe("2 of 2");
      expect(searchMarkOf("Write the spec")).toBe("current");
      const spec = screen.getByText("Write the spec").closest("[data-card-id]");
      expect(scrollIntoView.mock.contexts.at(-1)).toBe(spec);

      fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
      expect(searchMarkOf("Write the docs")).toBe("current");
      fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
      expect(searchMarkOf("Write the spec")).toBe("current");

      fireEvent.change(field, { target: { value: "nothing like it" } });
      await waitFor(() => expect(statusBeside(field)).toBe("No cards"));
      expect(screen.getByRole("button", { name: "Next match" })).toHaveProperty("disabled", true);

      fireEvent.keyDown(field, { key: "Escape" });
      await waitFor(() => expect(router.state.location.search).toEqual({}));
      expect(searchMarkOf("Write the docs")).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search cards" }));
    });

    it("leaves Ctrl+F to the browser in its field and in dialogs", async () => {
      renderApp("/boards/board?q=docs", boardApi());
      const field = await screen.findByRole("searchbox", { name: "Search cards" });
      expect(field).toHaveProperty("value", "docs");

      expect(fireEvent.keyDown(field, { key: "f", ctrlKey: true })).toBe(true);
      fireEvent.doubleClick(screen.getByText("Write the docs"));
      const window = await screen.findByRole("dialog");
      expect(fireEvent.keyDown(window, { key: "f", ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(document.body, { key: "f", ctrlKey: true })).toBe(false);
    });

    it("keeps the search when switching views", async () => {
      const router = renderApp("/boards/board?q=docs", boardApi());
      await screen.findByRole("searchbox", { name: "Search cards" });

      fireEvent.click(screen.getByRole("link", { name: "Tree" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/boards/board/tree"));
      expect(router.state.location.search).toEqual({ q: "docs" });
      expect(screen.getByRole("searchbox", { name: "Search cards" })).toHaveProperty(
        "value",
        "docs",
      );
    });
  });

  describe("tag filter", () => {
    /** The fixture with "Write the docs" tagged UI and "Build the API" bug, whose new cards join it. */
    function taggedApi() {
      const board = fixtureBoard();
      const [template] = board.cards;
      if (template === undefined) throw new Error("The fixture has no cards.");
      const tagIds: Record<string, string[]> = { docs: ["ui"], api: ["bug"] };
      let tagged = {
        ...board,
        cards: board.cards.map((card) => ({ ...card, tagIds: tagIds[card.id] ?? [] })),
      };
      return fakeApi()
        .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
        .on("GET /api/v1/boards/board", () => json(tagged))
        .on("POST /api/v1/boards/board/cards", (body) => {
          const card = { ...template, ...(body as object), id: "new", number: 6, position: "z" };
          tagged = { ...tagged, cards: [...tagged.cards, card] };
          return json(card, 201);
        });
    }

    function shownTitles(): (string | null)[] {
      return [...document.querySelectorAll('[data-slot="card-title"]')].map(
        (title) => title.textContent,
      );
    }

    it("shows only the cards with the tags it keeps, as the URL says", async () => {
      const router = renderApp("/boards/board", taggedApi());
      await screen.findByText("Write the docs");

      fireEvent.click(screen.getByRole("button", { name: "Filter by tag" }));
      fireEvent.click(await screen.findByRole("button", { name: "UI", pressed: false }));
      await waitFor(() => expect(router.state.location.search).toEqual({ tags: "UI" }));
      expect(shownTitles()).toEqual(["Write the docs"]);

      fireEvent.click(screen.getByRole("button", { name: "bug" }));
      await waitFor(() => expect(router.state.location.search).toEqual({ tags: "bug,UI" }));
      expect(shownTitles()).toEqual(["Write the docs", "Build the API"]);
      expect(screen.getByRole("button", { name: "UI", pressed: true })).toBeDefined();

      fireEvent.click(screen.getByRole("button", { name: "Show all cards" }));
      await waitFor(() => expect(router.state.location.search).toEqual({}));
      expect(shownTitles()).toHaveLength(5);
    });

    it("turns into a field in the bar, which Escape turns back into the button", async () => {
      renderApp("/boards/board?tags=bug,UI", taggedApi());
      await screen.findByText("Write the docs");

      fireEvent.click(screen.getByRole("button", { name: "Filter by tag: bug, UI" }));
      const field = await screen.findByRole("textbox", { name: "Find a tag" });
      await waitFor(() => expect(document.activeElement).toBe(field));
      expect(screen.queryByRole("button", { name: "Filter by tag: bug, UI" })).toBeNull();

      fireEvent.keyDown(field, { key: "ArrowDown" });
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "bug" }));
      fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "UI" }));
      fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
      fireEvent.keyDown(document.activeElement as Element, { key: "ArrowUp" });
      expect(document.activeElement).toBe(field);

      fireEvent.keyDown(field, { key: "Escape" });
      const button = await screen.findByRole("button", { name: "Filter by tag: bug, UI" });
      await waitFor(() => expect(document.activeElement).toBe(button));
      expect(screen.queryByRole("list", { name: "Tags to filter by" })).toBeNull();
    });

    it("goes back to the field before the first tag, and closes past the last", async () => {
      renderApp("/boards/board?tags=bug,UI", taggedApi());
      await screen.findByText("Write the docs");

      fireEvent.click(screen.getByRole("button", { name: "Filter by tag: bug, UI" }));
      const field = await screen.findByRole("textbox", { name: "Find a tag" });
      const first = screen.getByRole("button", { name: "bug" });
      first.focus();
      fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(field);

      const last = screen.getByRole("button", { name: "Show all cards" });
      last.focus();
      fireEvent.keyDown(last, { key: "Tab" });
      const button = await screen.findByRole("button", { name: "Filter by tag: bug, UI" });
      await waitFor(() => expect(document.activeElement).toBe(button));
    });

    it("hides the cards with a tag", async () => {
      const router = renderApp("/boards/board?tags=bug,UI", taggedApi());
      await screen.findByText("Write the docs");

      fireEvent.click(screen.getByRole("button", { name: "Filter by tag: bug, UI" }));
      fireEvent.click(await screen.findByRole("button", { name: "Hide cards tagged UI" }));
      await waitFor(() =>
        expect(router.state.location.search).toEqual({ tags: "bug", withoutTags: "UI" }),
      );
      expect(shownTitles()).toEqual(["Build the API"]);
      expect(
        screen.getByRole("button", { name: "Hide cards tagged UI", pressed: true }),
      ).toBeDefined();

      fireEvent.click(screen.getByRole("button", { name: "bug", pressed: true }));
      await waitFor(() => expect(router.state.location.search).toEqual({ withoutTags: "UI" }));
      expect(shownTitles()).toHaveLength(4);
      fireEvent.keyDown(screen.getByRole("textbox", { name: "Find a tag" }), { key: "Escape" });
      expect(await screen.findByRole("button", { name: "Filter by tag: not UI" })).toBeDefined();
    });

    it("finds tags by name, and keeps the first one found on Enter", async () => {
      const router = renderApp("/boards/board", taggedApi());
      await screen.findByText("Write the docs");

      fireEvent.click(screen.getByRole("button", { name: "Filter by tag" }));
      const field = await screen.findByRole("textbox", { name: "Find a tag" });
      fireEvent.change(field, { target: { value: "u" } });
      const list = screen.getByRole("list", { name: "Tags to filter by" });
      expect(within(list).getAllByRole("listitem")).toHaveLength(2);

      fireEvent.change(field, { target: { value: "i" } });
      expect(within(list).queryByRole("button", { name: "bug" })).toBeNull();
      fireEvent.keyDown(field, { key: "Enter" });
      await waitFor(() => expect(router.state.location.search).toEqual({ tags: "UI" }));

      fireEvent.change(field, { target: { value: "docs" } });
      expect(screen.getByText("No such tag.")).toBeDefined();
    });

    it("searches only the cards it keeps, and keeps both when switching views", async () => {
      const router = renderApp("/boards/board?q=write&tags=ui", taggedApi());
      const field = await screen.findByRole("searchbox", { name: "Search cards" });

      await waitFor(() =>
        expect(within(field.parentElement as HTMLElement).getByRole("status").textContent).toBe(
          "1 of 1",
        ),
      );
      fireEvent.click(screen.getByRole("link", { name: "Tree" }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/boards/board/tree"));
      expect(router.state.location.search).toEqual({ q: "write", tags: "ui" });
    });

    it("gives new cards the tags it keeps", async () => {
      const api = taggedApi();
      renderApp("/boards/board?tags=bug", api);
      await screen.findByText("Build the API");

      const todo = screen.getByRole("region", { name: "To do" });
      fireEvent.click(within(todo).getByRole("button", { name: "Add card" }));
      const title = within(todo).getByRole("textbox", { name: "New card in To do" });
      fireEvent.change(title, { target: { value: "Fix the crash" } });
      fireEvent.submit(title);

      await waitFor(() =>
        expect(api.sent("POST").map(({ body }) => body)).toEqual([
          { columnId: "todo", title: "Fix the crash", tagIds: ["bug"] },
        ]),
      );
      expect(await screen.findByText("Fix the crash")).toBeDefined();
    });
  });
});
