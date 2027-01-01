import type { BoardDetail, Card } from "@kanbranch/api-client";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { boardQuery } from "@/api/queries";
import {
  choose,
  type FakeApi,
  fakeApi,
  json,
  problem,
  renderApp,
  stubNarrowScreen,
  stubReactFlowApis,
} from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { type CardChanges, pendingCardId, withCardEdited, withoutCard } from "./card-edits";

function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

/**
 * A fake API serving the fixture board, which its card writes change. New cards wait for
 * `release`, so tests can see them before the API answers.
 */
function apiFor(board: BoardDetail, release: Promise<void> = Promise.resolve()): FakeApi {
  let created = 0;
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("POST /api/v1/boards/board/cards", async (body) => {
      await release;
      const { columnId, title } = body as Pick<Card, "columnId" | "title">;
      created += 1;
      const card: Card = { ...cardOf(board, "repo"), id: `new-${created}`, columnId, title };
      board.cards.push(card);
      return json(card, 201);
    })
    .on("PATCH /api/v1/cards/docs", (body) =>
      json(Object.assign(cardOf(board, "docs"), body as Partial<Card>)),
    )
    .on("PATCH /api/v1/cards/launch", (body) =>
      json(Object.assign(cardOf(board, "launch"), body as Partial<Card>)),
    )
    .on("POST /api/v1/cards/docs/move", (body) => {
      const { columnId } = body as Pick<Card, "columnId">;
      return json({ ...Object.assign(cardOf(board, "docs"), { columnId }), warnings: [] });
    })
    .on("DELETE /api/v1/cards/docs", () => {
      board.cards = board.cards.filter((card) => card.id !== "docs");
      board.dependencies = board.dependencies.filter(
        (edge) => edge.prerequisiteId !== "docs" && edge.dependentId !== "docs",
      );
      return new Response(null, { status: 204 });
    });
}

function titlesIn(laneName: string): (string | null | undefined)[] {
  return within(screen.getByRole("region", { name: laneName }))
    .queryAllByRole("listitem")
    .map((item) => item.querySelector('[data-slot="card-title"]')?.textContent);
}

/** The element that draws the card titled `title` in `lane`. */
function cardIn(lane: HTMLElement, title: string): HTMLElement {
  const card = within(lane).getByText(title).closest<HTMLElement>("[data-card-id]");
  if (card === null) throw new Error(`"${title}" is not on a card.`);
  return card;
}

async function editCard(title: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Edit "${title}"` }));
  return screen.findByRole("dialog", { name: (name) => name.endsWith(` ${title}`) });
}

/** Presses the title in the window's bar and types `title` in the field it turns into. */
function retitle(dialog: HTMLElement, from: string, title: string): HTMLElement {
  fireEvent.click(within(dialog).getByRole("button", { name: from }));
  const field = within(dialog).getByRole("textbox", { name: "Title" });
  fireEvent.change(field, { target: { value: title } });
  return field;
}

describe("adding cards", () => {
  it("adds cards one after another, then closes on Escape", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const lane = await screen.findByRole("region", { name: "In progress" });
    fireEvent.click(within(lane).getByRole("button", { name: "Add card" }));
    const field = within(lane).getByRole("textbox", { name: "New card in In progress" });
    expect(document.activeElement).toBe(field);

    fireEvent.change(field, { target: { value: "Review the API " } });
    fireEvent.submit(field);
    await waitFor(() => expect(field).toHaveProperty("value", ""));
    fireEvent.change(field, { target: { value: "Load test" } });
    fireEvent.submit(field);
    await waitFor(() => expect(titlesIn("In progress")).toHaveLength(3));
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: "Escape" });

    expect(titlesIn("In progress")).toEqual(["Build the API", "Review the API", "Load test"]);
    expect(api.sent("POST").map(({ body }) => body)).toEqual([
      { columnId: "doing", title: "Review the API" },
      { columnId: "doing", title: "Load test" },
    ]);
    expect(document.activeElement).toBe(within(lane).getByRole("button", { name: "Add card" }));
  });

  it("brings a new card into sight and outlines it, from its stand-in to the card itself", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => {
      scrollIntoView.mockRestore();
    });
    const saved = Promise.withResolvers<void>();
    renderApp("/boards/board", apiFor(fixtureBoard(), saved.promise));

    const lane = await screen.findByRole("region", { name: "In progress" });
    fireEvent.click(within(lane).getByRole("button", { name: "Add card" }));
    const field = within(lane).getByRole("textbox", { name: "New card in In progress" });
    fireEvent.change(field, { target: { value: "Review the API" } });
    fireEvent.submit(field);

    const pending = await waitFor(() => cardIn(lane, "Review the API"));
    expect(pending.dataset.cardId).toBe(pendingCardId("doing"));
    expect(pending.hasAttribute("data-shown")).toBe(true);
    expect(scrollIntoView.mock.contexts).toEqual([pending]);
    expect(scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
    expect(document.activeElement).toBe(field);

    saved.resolve();
    await waitFor(() => expect(cardIn(lane, "Review the API").dataset.cardId).toBe("new-1"));
    const card = cardIn(lane, "Review the API");
    await waitFor(() => expect(card.hasAttribute("data-shown")).toBe(true));
    expect(scrollIntoView.mock.contexts).toEqual([pending, card]);
    expect(document.activeElement).toBe(field);
  });
});

describe("CardWindow", () => {
  it("opens on a double click, like the Edit button, which is the card's only button", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    const title = await screen.findByText("Write the docs");
    const card = title.closest<HTMLElement>('[data-slot="card"]');
    if (card === null) throw new Error("The title is not on a card.");
    expect(within(card).getByText("#4")).toBeDefined();
    expect(within(card).getAllByRole("button")).toEqual([
      within(card).getByRole("button", { name: 'Edit "Write the docs"' }),
    ]);

    fireEvent.doubleClick(title);
    const dialog = await screen.findByRole("dialog", { name: "#4 Write the docs" });
    expect(dialog.getAttribute("data-slot")).toBe("floating-window");
    expect(within(dialog).getByRole("button", { name: "Write the docs" }).title).toBe(
      "Change the title",
    );
  });

  it("opens maximized on phones only", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));
    const dialog = await editCard("Write the docs");
    expect(within(dialog).getByRole("button", { name: "Maximize" })).toBeDefined();
    cleanup();

    stubNarrowScreen();
    renderApp("/boards/board", apiFor(fixtureBoard()));
    const onPhone = await editCard("Write the docs");
    fireEvent.click(within(onPhone).getByRole("button", { name: "Restore size" }));
    expect(within(onPhone).getByRole("button", { name: "Maximize" })).toBeDefined();
  });

  it("changes the title from the window's bar: Enter keeps it, Escape puts it back", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));
    const dialog = await editCard("Write the docs");

    const field = retitle(dialog, "Write the docs", "Write the guide");
    expect(document.activeElement).toBe(field);
    fireEvent.keyDown(field, { key: "Enter" });
    const title = within(dialog).getByRole("button", { name: "Write the guide" });
    expect(document.activeElement).toBe(title);

    fireEvent.keyDown(retitle(dialog, "Write the guide", "Something else"), { key: "Escape" });
    expect(within(dialog).getByRole("button", { name: "Write the guide" })).toBeDefined();
    expect(screen.getByRole("dialog")).toBe(dialog);

    fireEvent.blur(retitle(dialog, "Write the guide", "  "));
    expect(within(dialog).getByRole("button", { name: "Write the guide" })).toBeDefined();
    expect(within(dialog).queryByRole("textbox", { name: "Title" })).toBeNull();
  });

  it("stays open when the page behind is pressed, and starts afresh when opened again", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    let dialog = await editCard("Write the docs");
    fireEvent.pointerDown(document.body, { button: 0 });
    fireEvent.click(document.body);
    expect(screen.getByRole("dialog")).toBe(dialog);
    fireEvent.keyDown(retitle(dialog, "Write the docs", "Write the guide"), { key: "Enter" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    dialog = await editCard("Write the docs");
    expect(within(dialog).getByRole("button", { name: "Write the docs" })).toBeDefined();
  });

  it("saves the text and the unlock rule in one request", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const dialog = await editCard("Launch");
    retitle(dialog, "Launch", "Go live");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Every prerequisite done" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Waiting on Build the API and Write the docs")).toBeDefined();
    expect(api.sent("PATCH").map(({ body }) => body)).toEqual([
      { title: "Go live", unlockCondition: null },
    ]);
  });

  it("edits a card's title and description, sending only what changed", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const dialog = await editCard("Write the docs");
    retitle(dialog, "Write the docs", "Write the guide");
    fireEvent.click(within(dialog).getByRole("tab", { name: "Write" }));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Description" }), {
      target: { value: "Install, then first board." },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(titlesIn("To do")).toContain("Write the guide");
    expect(screen.getByText("Install, then first board.")).toBeDefined();
    expect(api.sent("PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/cards/docs",
        body: { title: "Write the guide", description: "Install, then first board." },
        ifMatch: '"revision-docs"',
      },
    ]);
  });

  it("asks before saving over what someone else saved since the window opened", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => {
      scrollIntoView.mockRestore();
    });
    const board = fixtureBoard();
    const api = apiFor(board).on("PATCH /api/v1/cards/docs", () =>
      problem({
        type: "/problems/card-changed",
        status: 412,
        detail: "Card #4 changed since you read it.",
        revision: "revision-theirs",
      }),
    );
    renderApp("/boards/board", api);

    const dialog = await editCard("Write the docs");
    retitle(dialog, "Write the docs", "Write the guide");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toContain(
      "Someone else changed this card's title, description or rule since you opened it.",
    );
    expect(scrollIntoView.mock.contexts).toEqual([alert]);

    api.on("PATCH /api/v1/cards/docs", (body) =>
      json(Object.assign(cardOf(board, "docs"), body as Partial<Card>)),
    );
    fireEvent.click(within(alert).getByRole("button", { name: "Save anyway" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(titlesIn("To do")).toContain("Write the guide");
    expect(api.sent("PATCH").map(({ ifMatch }) => ifMatch)).toEqual([
      '"revision-docs"',
      '"revision-theirs"',
    ]);
  });

  it("rates a card with its board's levels, and shows them on it", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const dialog = await editCard("Write the docs");
    await choose(within(dialog).getByRole("combobox", { name: "Priority" }), "High");
    await choose(within(dialog).getByRole("combobox", { name: "Complexity" }), "S");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Levels are not part of the revision, so their changes replace others' without asking.
    expect(api.sent("PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/cards/docs",
        body: { priorityId: "high", complexityId: "s" },
      },
    ]);
    const card = cardIn(screen.getByRole("region", { name: "To do" }), "Write the docs");
    expect(
      within(card)
        .getAllByRole("listitem")
        .map((chip) => chip.textContent),
    ).toEqual(["Priority: High", "Complexity: S"]);
    const unrated = cardIn(screen.getByRole("region", { name: "To do" }), "Launch");
    expect(within(unrated).queryAllByRole("listitem")).toEqual([]);
  });

  it("leaves the column to dragging in the kanban", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    const dialog = await editCard("Write the docs");
    expect(within(dialog).queryByRole("combobox", { name: "Column" })).toBeNull();
    expect(within(dialog).getByRole("combobox", { name: "Priority" })).toBeDefined();
  });

  it("moves a card to another column after saving what else the form changed", async () => {
    stubReactFlowApis();
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board/tree", api);

    const dialog = await editCard("Write the docs");
    retitle(dialog, "Write the docs", "Write the guide");
    await choose(within(dialog).getByRole("combobox", { name: "Column" }), "In progress");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("PATCH").map(({ body }) => body)).toEqual([{ title: "Write the guide" }]);
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/cards/docs/move", body: { columnId: "doing" } },
    ]);
  });

  it("keeps a locked card out of the columns the lock policy closes to it", async () => {
    stubReactFlowApis();
    renderApp("/boards/board/tree", apiFor(fixtureBoard()));

    const dialog = await editCard("Launch");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Column" }));

    expect(
      within(await screen.findByRole("listbox"))
        .getAllByRole("option")
        .map((option) => [option.textContent, option.getAttribute("aria-disabled")]),
    ).toEqual([
      ["To do", null],
      ["In progressLocked", "true"],
      ["DoneLocked", "true"],
      ["ArchiveLocked", "true"],
    ]);
  });

  it("tags a card with the workspace's tags or a new one, and shows them on it", async () => {
    const board = fixtureBoard();
    const api = apiFor(board).on("POST /api/v1/workspaces/workspace/tags", (body) => {
      const tag = { id: "copy", name: (body as { name: string }).name, color: "green" as const };
      board.tags = [...board.tags, tag].toSorted((first, second) =>
        first.name.toLowerCase().localeCompare(second.name.toLowerCase()),
      );
      return json(tag, 201);
    });
    renderApp("/boards/board", api);

    const dialog = await editCard("Write the docs");
    const field = within(dialog).getByRole("combobox", { name: "Tags" });
    field.focus();
    fireEvent.input(field, { target: { value: "u" }, inputType: "insertText" });
    fireEvent.click(await screen.findByRole("option", { name: "UI" }));
    expect(await within(dialog).findByRole("button", { name: "Remove tag UI" })).toBeDefined();

    fireEvent.input(field, { target: { value: " Copy " }, inputType: "insertText" });
    expect(await screen.findByRole("option", { name: 'Make tag "Copy"' })).toBeDefined();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await within(dialog).findByRole("button", { name: "Remove tag Copy" })).toBeDefined();
    expect(field).toHaveProperty("value", "");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/workspaces/workspace/tags", body: { name: "Copy" } },
    ]);
    // Tags are not part of the revision either.
    expect(api.sent("PATCH")).toEqual([
      { method: "PATCH", path: "/api/v1/cards/docs", body: { tagIds: ["copy", "ui"] } },
    ]);
    const card = cardIn(screen.getByRole("region", { name: "To do" }), "Write the docs");
    const tags = within(card).getByRole("list", { name: "Tags" });
    expect(
      within(tags)
        .getAllByRole("listitem")
        .map((chip) => chip.textContent),
    ).toEqual(["Copy", "UI"]);
  });

  it("previews the description as Markdown, and goes back to writing on a click", async () => {
    const board = fixtureBoard();
    Object.assign(cardOf(board, "docs"), {
      description: "Covers **setup** and:\n\n- boards\n- agents",
    });
    renderApp("/boards/board", apiFor(board));
    const dialog = await editCard("Write the docs");

    const preview = within(dialog).getByRole("tabpanel", { name: "Preview" });
    expect(within(preview).getByText("setup").tagName).toBe("STRONG");
    expect(
      within(preview)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["boards", "agents"]);
    expect(within(dialog).queryByRole("textbox", { name: "Description" })).toBeNull();

    fireEvent.click(preview);
    const field = within(dialog).getByRole("textbox", { name: "Description" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Only _this_ now." } });
    fireEvent.click(within(dialog).getByRole("tab", { name: "Preview" }));
    expect(within(dialog).getByText("this").tagName).toBe("EM");
  });

  it("keeps previewing when a click selected text in it or pressed a link", async () => {
    const board = fixtureBoard();
    Object.assign(cardOf(board, "docs"), { description: "See the [guide](https://example.com)." });
    renderApp("/boards/board", apiFor(board));
    const dialog = await editCard("Write the docs");
    const preview = within(dialog).getByRole("tabpanel", { name: "Preview" });

    const range = document.createRange();
    range.selectNodeContents(within(preview).getByText(/See the/));
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    fireEvent.click(preview);
    window.getSelection()?.removeAllRanges();
    fireEvent.click(within(preview).getByRole("link", { name: "guide" }));

    expect(within(dialog).getByRole("tabpanel", { name: "Preview" })).toBe(preview);
    expect(within(dialog).queryByRole("textbox", { name: "Description" })).toBeNull();
  });

  it("opens on writing when there is no description yet", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));
    const dialog = await editCard("Launch");

    expect(within(dialog).getByRole("tab", { name: "Write" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(within(dialog).getByRole("textbox", { name: "Description" })).toBeDefined();
  });

  it("deletes a card after saying who stops waiting on it", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const dialog = await editCard("Write the docs");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete card" }));
    const question = await screen.findByRole("alertdialog", { name: 'Delete "Write the docs"?' });
    expect(
      within(question).getByText(/^1 card requires it and will stop waiting on it\./),
    ).toBeDefined();
    fireEvent.click(within(question).getByRole("button", { name: "Delete card" }));

    await waitFor(() => expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.sent("DELETE")).toEqual([
      { method: "DELETE", path: "/api/v1/cards/docs", body: undefined },
    ]);
  });

  it("shows a level others changed meanwhile, unless it was chosen here", async () => {
    const board = fixtureBoard();
    const api = apiFor(board);
    const router = renderApp("/boards/board", api);
    const dialog = within(await editCard("Write the docs"));
    await choose(dialog.getByRole("combobox", { name: "Complexity" }), "S");

    board.cards = board.cards.map((card) =>
      card.id === "docs" ? { ...card, priorityId: "urgent", complexityId: "xl" } : card,
    );
    await act(() => router.options.context.queryClient.invalidateQueries(boardQuery("board")));

    await waitFor(() =>
      expect(dialog.getByRole("combobox", { name: "Priority" }).textContent).toContain("Urgent"),
    );
    expect(dialog.getByRole("combobox", { name: "Complexity" }).textContent).toContain("S");
  });

  it("leads card numbers in the description to their cards, on this board or another", async () => {
    const board = fixtureBoard();
    Object.assign(cardOf(board, "docs"), { description: "After #2 and #7, not #99." });
    const far: Card = { ...cardOf(board, "spec"), id: "far", boardId: "other", number: 7 };
    const other: BoardDetail = {
      ...fixtureBoard(),
      id: "other",
      name: "Other",
      cards: [{ ...far, title: "Far away" }],
      dependencies: [],
    };
    const api = apiFor(board)
      .on("GET /api/v1/workspaces/workspace/cards/7", () => json({ ...far, title: "Far away" }))
      .on("GET /api/v1/boards/other", () => json(other));
    const router = renderApp("/boards/board", api);

    let dialog = await editCard("Write the docs");
    expect(await within(dialog).findByRole("link", { name: "#7 Far away" })).toBeDefined();
    expect(within(dialog).getByText(/not #99/)).toBeDefined();
    fireEvent.click(within(dialog).getByRole("link", { name: "#2 Build the API" }));
    dialog = await screen.findByRole("dialog", { name: "#2 Build the API" });

    await editCard("Write the docs");
    fireEvent.click(await screen.findByRole("link", { name: "#7 Far away" }));
    expect(await screen.findByRole("dialog", { name: "#7 Far away" })).toBeDefined();
    await waitFor(() => expect(router.state.location.pathname).toBe("/boards/other"));
  });

  it("asks before a card number's link leaves changes unsaved", async () => {
    const board = fixtureBoard();
    Object.assign(cardOf(board, "docs"), { description: "After #2." });
    renderApp("/boards/board", apiFor(board));
    const dialog = await editCard("Write the docs");

    fireEvent.keyDown(retitle(dialog, "Write the docs", "Write the guide"), { key: "Enter" });
    fireEvent.click(within(dialog).getByRole("link", { name: "#2 Build the API" }));
    const question = await screen.findByRole("alertdialog", { name: "Discard your changes?" });
    expect(dialog.isConnected).toBe(true);
    fireEvent.click(within(question).getByRole("button", { name: "Discard changes" }));

    expect(await screen.findByRole("dialog", { name: "#2 Build the API" })).toBeDefined();
  });

  it("closes when someone else deletes its card", async () => {
    const board = fixtureBoard();
    const router = renderApp("/boards/board", apiFor(board));
    await editCard("Write the docs");

    Object.assign(board, withoutCard(board, "docs"));
    await act(() => router.options.context.queryClient.invalidateQueries(boardQuery("board")));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]);
  });
});

describe("prerequisites in the card's window", () => {
  /** A fake API whose edits of "launch" also link and unlink cards, as the real one does. */
  function linkingApiFor(board: BoardDetail): FakeApi {
    return apiFor(board).on("PATCH /api/v1/cards/launch", (body) => {
      const changes = body as CardChanges;
      Object.assign(board, withCardEdited(board, { cardId: "launch", changes }));
      return json(cardOf(board, "launch"));
    });
  }

  function prerequisitesIn(dialog: HTMLElement): (string | null)[] {
    const list = within(dialog).queryByRole("list", { name: "Prerequisites" });
    return list === null
      ? []
      : within(list)
          .getAllByRole("listitem")
          .map((item) => item.textContent);
  }

  function pickerIn(dialog: HTMLElement): HTMLElement {
    return within(dialog).getByRole("combobox", { name: "Add a prerequisite" });
  }

  /** Types `text` as a keyboard does: without an `inputType` it would look like autofill. */
  function search(picker: HTMLElement, text: string): void {
    picker.focus();
    fireEvent.input(picker, { target: { value: text }, inputType: "insertText" });
  }

  async function foundCards(): Promise<HTMLElement[]> {
    return within(await screen.findByRole("listbox")).findAllByRole("option");
  }

  async function pick(picker: HTMLElement, text: string): Promise<void> {
    search(picker, text);
    const [option, ...others] = await foundCards();
    if (option === undefined || others.length > 0) throw new Error(`"${text}" isn't one card.`);
    fireEvent.click(option);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  }

  function save(dialog: HTMLElement): void {
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  }

  it("adds the card found by typing on Enter, ready for the next one", async () => {
    const api = linkingApiFor(fixtureBoard());
    renderApp("/boards/board", api);
    const dialog = await editCard("Launch");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Every prerequisite done" }));

    const picker = pickerIn(dialog);
    search(picker, "repos");
    expect((await foundCards()).map((option) => option.textContent)).toEqual([
      "#3Set up the repositoryTo do",
    ]);
    fireEvent.keyDown(picker, { key: "Enter" });

    await waitFor(() =>
      expect(prerequisitesIn(dialog)).toEqual([
        "#2Build the APIIn progress",
        "#3Set up the repositoryTo do",
        "#4Write the docsTo do",
      ]),
    );
    expect(picker).toHaveProperty("value", "");
    expect(document.activeElement).toBe(picker);
    expect(within(dialog).getByText(/waits on/).textContent).toBe(
      'With this rule, "Launch" waits on Build the API, Set up the repository and Write the docs.',
    );
    expect(api.sent("PATCH")).toEqual([]);

    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.requests.slice(-2).map(({ method, path }) => `${method} ${path}`)).toEqual([
      "PATCH /api/v1/cards/launch",
      "GET /api/v1/boards/board",
    ]);
    expect(api.sent("PATCH")[0]?.body).toEqual({
      unlockCondition: null,
      prerequisiteIds: ["api", "repo", "docs"],
    });
  });

  it("finds cards by their number too", async () => {
    renderApp("/boards/board", linkingApiFor(fixtureBoard()));
    const dialog = await editCard("Launch");

    search(pickerIn(dialog), "#3");
    expect((await foundCards()).map((option) => option.textContent)).toEqual([
      "#3Set up the repositoryTo do",
    ]);
  });

  it("doesn't save the form on Enter when no card matches", async () => {
    const api = linkingApiFor(fixtureBoard());
    renderApp("/boards/board", api);
    const dialog = await editCard("Launch");

    const picker = pickerIn(dialog);
    search(picker, "nothing like this");
    expect(await screen.findByText("No other cards found.")).toBeDefined();

    expect(fireEvent.keyDown(picker, { key: "Enter" })).toBe(false);
    expect(picker).toHaveProperty("value", "");
    expect(screen.getByRole("dialog", { name: "#5 Launch" })).toBe(dialog);
  });

  it("shows but refuses cards that would close a loop", async () => {
    renderApp("/boards/board", linkingApiFor(fixtureBoard()));
    const dialog = await editCard("Set up the repository");
    expect(within(dialog).getByText(/requires no other cards/)).toBeDefined();

    search(pickerIn(dialog), "launch");
    const [option] = await foundCards();
    expect(option?.textContent).toBe("#5LaunchWould close a loop");
    expect(option?.getAttribute("aria-disabled")).toBe("true");

    if (option !== undefined) fireEvent.click(option);
    fireEvent.keyDown(pickerIn(dialog), { key: "Enter" });
    expect(prerequisitesIn(dialog)).toEqual([]);
  });

  it("removes prerequisites from the rule too, keeping focus in the list", async () => {
    const api = linkingApiFor(fixtureBoard());
    renderApp("/boards/board", api);
    const dialog = await editCard("Launch");
    const removeButton = (title: string) =>
      within(dialog).getByRole("button", { name: `Stop requiring "${title}"` });

    fireEvent.click(removeButton("Build the API"));
    expect(prerequisitesIn(dialog)).toEqual(["#4Write the docsTo do"]);
    expect(document.activeElement).toBe(removeButton("Write the docs"));
    expect(within(dialog).getAllByRole("combobox", { name: "Card" })).toHaveLength(1);

    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Waiting on Write the docs")).toBeDefined();
    // The API takes the card it no longer requires out of its rule.
    expect(api.sent("PATCH").map(({ body }) => body)).toEqual([{ prerequisiteIds: ["docs"] }]);
  });

  it("saves the card and its links in one request, with the revision it read", async () => {
    const api = linkingApiFor(fixtureBoard());
    renderApp("/boards/board", api);
    const dialog = await editCard("Launch");

    retitle(dialog, "Launch", "Go live");
    fireEvent.click(within(dialog).getByRole("button", { name: 'Stop requiring "Build the API"' }));
    save(dialog);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      api.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, ifMatch }) => [method, path, ifMatch]),
    ).toEqual([["PATCH", "/api/v1/cards/launch", '"revision-launch"']]);
    expect(api.sent("PATCH")[0]?.body).toEqual({ title: "Go live", prerequisiteIds: ["docs"] });
  });

  it("moves focus to the field once the last prerequisite goes", async () => {
    renderApp("/boards/board", linkingApiFor(fixtureBoard()));
    const dialog = await editCard("Write the docs");

    fireEvent.click(
      within(dialog).getByRole("button", { name: 'Stop requiring "Write the spec"' }),
    );

    expect(prerequisitesIn(dialog)).toEqual([]);
    expect(document.activeElement).toBe(pickerIn(dialog));
  });

  it("marks prerequisites a custom rule leaves out", async () => {
    renderApp("/boards/board", linkingApiFor(fixtureBoard()));
    const dialog = await editCard("Launch");

    await pick(pickerIn(dialog), "repos");
    expect(prerequisitesIn(dialog)).toContain("#3Set up the repositoryNot in the rule");

    fireEvent.click(within(dialog).getByRole("button", { name: "Card" }));
    expect(prerequisitesIn(dialog)).toContain("#3Set up the repositoryTo do");
  });

  it("keeps the form open when its links are refused, and saves them when saved again", async () => {
    const board = fixtureBoard();
    const api = apiFor(board).on("PATCH /api/v1/cards/launch", () =>
      problem({
        type: "/problems/dependency-cycle",
        status: 409,
        detail: "These prerequisites would close a cycle: repo -> launch -> repo.",
        cycle: ["repo", "launch", "repo"],
      }),
    );
    renderApp("/boards/board", api);
    const dialog = await editCard("Launch");
    await pick(pickerIn(dialog), "spec");
    await pick(pickerIn(dialog), "repos");

    save(dialog);
    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      'Could not save the card. That would close a loop: "Set up the repository" → "Launch" → "Set up the repository".',
    );
    expect(prerequisitesIn(dialog)).toHaveLength(4);
    expect(board.dependencies.filter(({ dependentId }) => dependentId === "launch")).toHaveLength(
      2,
    );

    api.on("PATCH /api/v1/cards/launch", () => json(cardOf(board, "launch")));
    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const sent = api.sent("PATCH").map(({ body }) => body);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]).toMatchObject({ prerequisiteIds: ["spec", "api", "repo", "docs"] });
  });
});

describe("its card on the board", () => {
  /** Waits a frame, after which a view shows the card of a window that is open. */
  const nextFrame = () => act(() => new Promise((resolve) => requestAnimationFrame(resolve)));

  it("stays where it is when the window opens on the board", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    await editCard("Write the docs");
    await nextFrame();
    const card = document.querySelector('[data-board-view] [data-card-id="docs"]');
    expect(card?.hasAttribute("data-shown")).toBe(false);
  });

  it("shows in the view switched to while the window is open, outlined until it closes", async () => {
    stubReactFlowApis();
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => scrollIntoView.mockRestore());
    renderApp("/boards/board", apiFor(fixtureBoard()));
    const dialog = await editCard("Write the docs");

    fireEvent.click(screen.getByRole("link", { name: "Tree" }));
    const node = await waitFor(() => {
      const found = document.querySelector(
        '[data-board-view] .react-flow__node [data-card-id="docs"]',
      );
      expect(found?.getAttribute("data-shown")).toBe("held");
      return found;
    });

    fireEvent.click(screen.getByRole("link", { name: "Kanban" }));
    await waitFor(() => {
      const tile = document.querySelector('[data-board-view] li [data-card-id="docs"]');
      expect(tile?.getAttribute("data-shown")).toBe("held");
    });
    expect(node?.isConnected).toBe(false);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      document.querySelector('[data-board-view] [data-card-id="docs"]')?.getAttribute("data-shown"),
    ).toBe("");
  });
});
