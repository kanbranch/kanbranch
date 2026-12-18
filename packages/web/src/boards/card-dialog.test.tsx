import type { BoardDetail, Card } from "@kanbranch/api-client";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { boardQuery } from "@/api/queries";
import { type FakeApi, fakeApi, json, problem, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { withoutCard } from "./card-edits";
import { withDependency, withoutDependency } from "./dependency-edits";

function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

/** A fake API serving the fixture board, which its card writes change. */
function apiFor(board: BoardDetail): FakeApi {
  let created = 0;
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("POST /api/v1/boards/board/cards", (body) => {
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

async function editCard(title: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Edit "${title}"` }));
  return screen.findByRole("dialog", { name: /^Edit card #\d+$/ });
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
    fireEvent.keyDown(field, { key: "Escape" });

    expect(titlesIn("In progress")).toEqual(["Build the API", "Review the API", "Load test"]);
    expect(api.sent("POST").map(({ body }) => body)).toEqual([
      { columnId: "doing", title: "Review the API" },
      { columnId: "doing", title: "Load test" },
    ]);
    expect(document.activeElement).toBe(within(lane).getByRole("button", { name: "Add card" }));
  });
});

describe("CardDialog", () => {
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
    const dialog = await screen.findByRole("dialog", { name: "Edit card #4" });
    expect(within(dialog).getByRole("textbox", { name: "Title" })).toHaveProperty(
      "value",
      "Write the docs",
    );
  });

  it("closes on a click outside, but not on the second click of the double click that opened it", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));
    function clickOutside(detail: number): void {
      const backdrop = document.querySelector('[data-slot="dialog-overlay"]');
      if (backdrop === null) throw new Error("The dialog has no backdrop.");
      fireEvent.pointerDown(backdrop, { pointerType: "mouse" });
      fireEvent.mouseDown(backdrop, { detail });
      fireEvent.click(backdrop, { detail });
    }

    const dialog = await editCard("Write the docs");
    clickOutside(2);
    expect(screen.queryByRole("dialog")).toBe(dialog);

    clickOutside(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("saves the text and the unlock rule in one request", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const dialog = await editCard("Launch");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Title" }), {
      target: { value: "Go live" },
    });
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
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Title" }), {
      target: { value: "Write the guide" },
    });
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
      },
    ]);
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

describe("prerequisites in the card's dialog", () => {
  /** A fake API that also links cards to "launch" and unlinks them, as the real one does. */
  function linkingApiFor(board: BoardDetail): FakeApi {
    const api = apiFor(board);
    for (const prerequisiteId of ["spec", "repo", "docs", "api"]) {
      const route = `/api/v1/cards/launch/prerequisites/${prerequisiteId}`;
      const dependency = { prerequisiteId, dependentId: "launch" };
      api
        .on(`PUT ${route}`, () => {
          Object.assign(board, withDependency(board, dependency));
          return json(dependency, 201);
        })
        .on(`DELETE ${route}`, () => {
          Object.assign(board, withoutDependency(board, dependency));
          return new Response(null, { status: 204 });
        });
    }
    return api;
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
      "Set up the repositoryTo do",
    ]);
    fireEvent.keyDown(picker, { key: "Enter" });

    await waitFor(() =>
      expect(prerequisitesIn(dialog)).toEqual([
        "Build the APIIn progress",
        "Set up the repositoryTo do",
        "Write the docsTo do",
      ]),
    );
    expect(picker).toHaveProperty("value", "");
    expect(document.activeElement).toBe(picker);
    expect(within(dialog).getByText(/waits on/).textContent).toBe(
      'With this rule, "Launch" waits on Build the API, Set up the repository and Write the docs.',
    );
    expect(api.sent("PUT")).toEqual([]);

    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.requests.slice(-3).map(({ method, path }) => `${method} ${path}`)).toEqual([
      "PUT /api/v1/cards/launch/prerequisites/repo",
      "PATCH /api/v1/cards/launch",
      "GET /api/v1/boards/board",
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
    expect(screen.getByRole("dialog", { name: "Edit card #5" })).toBe(dialog);
  });

  it("shows but refuses cards that would close a loop", async () => {
    renderApp("/boards/board", linkingApiFor(fixtureBoard()));
    const dialog = await editCard("Set up the repository");
    expect(within(dialog).getByText(/requires no other cards/)).toBeDefined();

    search(pickerIn(dialog), "launch");
    const [option] = await foundCards();
    expect(option?.textContent).toBe("LaunchWould close a loop");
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
    expect(prerequisitesIn(dialog)).toEqual(["Write the docsTo do"]);
    expect(document.activeElement).toBe(removeButton("Write the docs"));
    expect(within(dialog).getAllByRole("combobox", { name: "Card" })).toHaveLength(1);

    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Waiting on Write the docs")).toBeDefined();
    expect(api.sent("DELETE").map(({ path }) => path)).toEqual([
      "/api/v1/cards/launch/prerequisites/api",
    ]);
    expect(api.sent("PATCH")).toEqual([]);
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
    expect(prerequisitesIn(dialog)).toContain("Set up the repositoryNot in the rule");

    fireEvent.click(within(dialog).getByRole("button", { name: "Card" }));
    expect(prerequisitesIn(dialog)).toContain("Set up the repositoryTo do");
  });

  it("keeps the form open when a link is refused, and does the rest when saved again", async () => {
    const board = fixtureBoard();
    const api = linkingApiFor(board);
    const route = "PUT /api/v1/cards/launch/prerequisites/repo";
    api.on(route, () =>
      problem({
        type: "/problems/dependency-cycle",
        status: 409,
        detail: "This dependency would close a cycle: repo -> launch -> repo.",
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

    api.on(route, () => json({ prerequisiteId: "repo", dependentId: "launch" }, 201));
    save(dialog);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("PUT").map(({ path }) => path.split("/").at(-1))).toEqual([
      "spec",
      "repo",
      "repo",
    ]);
  });
});
