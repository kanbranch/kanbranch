import type { BoardDetail, Card, Column } from "@kanbranch/api-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished } from "vitest";
import { boardQuery } from "@/api/queries";
import { AppToaster } from "@/components/app-toaster";
import { type FakeApi, fakeApi, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { undoKeyOf } from "./use-board-undo";

function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

/**
 * A fake API serving `board`, which deleting, restoring and editing "docs" change. Deletes wait
 * for `release`.
 */
function apiFor(board: BoardDetail, release: Promise<void> = Promise.resolve()): FakeApi {
  const docs = cardOf(board, "docs");
  const docsIndex = board.cards.indexOf(docs);
  const links = board.dependencies.filter(
    (edge) => edge.prerequisiteId === "docs" || edge.dependentId === "docs",
  );
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("PATCH /api/v1/cards/docs", (body) =>
      json(Object.assign(cardOf(board, "docs"), body as Partial<Card>)),
    )
    .on("DELETE /api/v1/cards/docs", async () => {
      await release;
      board.cards = board.cards.filter((card) => card.id !== "docs");
      board.dependencies = board.dependencies.filter((edge) => !links.includes(edge));
      return new Response(null, { status: 204 });
    })
    .on("POST /api/v1/cards/docs/restore", () => {
      board.cards = board.cards.toSpliced(docsIndex, 0, docs);
      board.dependencies = [...board.dependencies, ...links];
      return json(docs, 201);
    });
}

function renderBoard(api: FakeApi): ReturnType<typeof renderApp> {
  onTestFinished(() => {
    toast.dismiss();
  });
  render(<AppToaster />);
  return renderApp("/boards/board", api);
}

function titlesIn(laneName: string): (string | null | undefined)[] {
  return within(screen.getByRole("region", { name: laneName }))
    .queryAllByRole("listitem")
    .map((item) => item.querySelector('[data-slot="card-title"]')?.textContent);
}

function press(key: string, modifiers: { shiftKey?: boolean } = {}): void {
  fireEvent.keyDown(document.body, { key, ctrlKey: true, ...modifiers });
}

async function editCard(title: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Edit "${title}"` }));
  return screen.findByRole("dialog", { name: (name) => name.endsWith(` ${title}`) });
}

async function deleteDocs(): Promise<void> {
  await askToDeleteDocs();
  await waitFor(() => expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]));
}

async function askToDeleteDocs(): Promise<void> {
  const dialog = await editCard("Write the docs");
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete card" }));
  const question = await screen.findByRole("alertdialog");
  fireEvent.click(within(question).getByRole("button", { name: "Delete card" }));
}

async function renameDocs(title: string): Promise<void> {
  const dialog = await editCard("Write the docs");
  fireEvent.click(within(dialog).getByRole("button", { name: "Write the docs" }));
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Title" }), {
    target: { value: title },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("useBoardUndo", () => {
  it("restores a deleted card on Ctrl+Z and deletes it again on Ctrl+Y", async () => {
    const api = apiFor(fixtureBoard());
    renderBoard(api);
    await deleteDocs();

    press("z");
    await waitFor(() =>
      expect(titlesIn("To do")).toEqual(["Set up the repository", "Write the docs", "Launch"]),
    );
    expect(await screen.findByText("Undid deleting #4 Write the docs.")).toBeDefined();
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/cards/docs/restore", body: undefined },
    ]);

    press("y");
    await waitFor(() => expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]));
    expect(await screen.findByText("Redid deleting #4 Write the docs.")).toBeDefined();
    expect(api.sent("DELETE")).toHaveLength(2);
  });

  it("waits for the API to take a change before undoing it", async () => {
    let answer = () => {};
    const api = apiFor(
      fixtureBoard(),
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderBoard(api);
    await askToDeleteDocs();
    await waitFor(() => expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]));

    press("z");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText("Nothing to undo.")).toBeNull();
    answer();

    expect(await screen.findByText("Undid deleting #4 Write the docs.")).toBeDefined();
    expect(api.sent("POST")).toHaveLength(1);
  });

  it("puts an edit back with the card's revision, and redoes it on Ctrl+Shift+Z", async () => {
    const api = apiFor(fixtureBoard());
    renderBoard(api);
    await renameDocs("Write the guide");

    press("z");
    expect(await screen.findByText("Undid editing #4 Write the guide.")).toBeDefined();
    expect(api.sent("PATCH").at(-1)).toMatchObject({
      body: { title: "Write the docs" },
      ifMatch: '"revision-docs"',
    });

    press("z", { shiftKey: true });
    expect(await screen.findByText("Redid editing #4 Write the guide.")).toBeDefined();
    expect(api.sent("PATCH").at(-1)).toMatchObject({ body: { title: "Write the guide" } });
  });

  it("leaves a change someone else changed since, saying so", async () => {
    const board = fixtureBoard();
    const api = apiFor(board);
    const router = renderBoard(api);
    await renameDocs("Write the guide");

    cardOf(board, "docs").title = "Write the manual";
    await act(() => router.options.context.queryClient.invalidateQueries(boardQuery("board")));
    await screen.findByText("Write the manual");

    press("z");
    expect(await screen.findByText("Could not undo editing #4 Write the guide.")).toBeDefined();
    expect(screen.getByText("It changed since.")).toBeDefined();
    expect(api.sent("PATCH")).toHaveLength(1);

    press("z");
    expect(await screen.findByText("Nothing to undo.")).toBeDefined();
  });

  it("undoes changes to the board's settings and columns", async () => {
    const board = fixtureBoard();
    const [archive] = board.columns.splice(3, 1);
    const api = fakeApi()
      .on("GET /api/v1/boards/board", () => json(board))
      .on("PATCH /api/v1/boards/board", (body) => json(Object.assign(board, body as object)))
      .on("POST /api/v1/boards/board/columns", () => {
        board.columns = [...board.columns, archive as Column];
        return json(archive, 201);
      })
      .on("DELETE /api/v1/columns/archive", () => {
        board.columns = board.columns.filter(({ id }) => id !== "archive");
        return new Response(null, { status: 204 });
      })
      .on("POST /api/v1/columns/archive/restore", () => {
        board.columns = [...board.columns, archive as Column];
        return json(archive, 201);
      });
    renderBoard(api);

    fireEvent.click(await screen.findByRole("button", { name: "Board settings" }));
    const settings = await screen.findByRole("dialog", { name: "Board settings" });
    fireEvent.click(within(settings).getByRole("radio", { name: /^Warn/ }));
    await waitFor(() => expect(board.lockPolicy).toBe("warn"));
    fireEvent.click(await screen.findByRole("button", { name: "Add column" }));
    const window = await screen.findByRole("dialog", { name: "New column" });
    fireEvent.change(within(window).getByRole("textbox", { name: "Name" }), {
      target: { value: "Archive" },
    });
    fireEvent.click(within(window).getByRole("button", { name: "Add column" }));
    await screen.findByRole("region", { name: "Archive" });

    press("z");
    expect(await screen.findByText("Undid adding the column Archive.")).toBeDefined();
    expect(screen.queryByRole("region", { name: "Archive" })).toBeNull();
    press("z");
    expect(await screen.findByText("Undid setting moving locked cards to Warn.")).toBeDefined();
    expect(board.lockPolicy).toBe("block");
    press("y");
    press("y");
    expect(await screen.findByText("Redid adding the column Archive.")).toBeDefined();
    expect(screen.getByRole("region", { name: "Archive" })).toBeDefined();
    expect(board.lockPolicy).toBe("warn");
  });

  it("leaves the keys to text fields", async () => {
    const api = apiFor(fixtureBoard());
    renderBoard(api);
    await deleteDocs();

    const dialog = await editCard("Launch");
    fireEvent.click(within(dialog).getByRole("button", { name: "Launch" }));
    const field = within(dialog).getByRole("textbox", { name: "Title" });
    fireEvent.keyDown(field, { key: "z", ctrlKey: true });

    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(api.sent("POST")).toEqual([]);
  });
});

describe("undoKeyOf", () => {
  function key(key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
    return new KeyboardEvent("keydown", { key, ...modifiers });
  }

  it("undoes on Ctrl+Z or Cmd+Z, and redoes on Ctrl+Y or with Shift", () => {
    expect(undoKeyOf(key("z", { ctrlKey: true }))).toBe("undo");
    expect(undoKeyOf(key("z", { metaKey: true }))).toBe("undo");
    expect(undoKeyOf(key("Z", { ctrlKey: true, shiftKey: true }))).toBe("redo");
    expect(undoKeyOf(key("y", { ctrlKey: true }))).toBe("redo");
  });

  it("passes over other keys and modifiers", () => {
    expect(undoKeyOf(key("z"))).toBeUndefined();
    expect(undoKeyOf(key("z", { ctrlKey: true, altKey: true }))).toBeUndefined();
    expect(undoKeyOf(key("y", { ctrlKey: true, shiftKey: true }))).toBeUndefined();
    expect(undoKeyOf(key("x", { ctrlKey: true }))).toBeUndefined();
  });
});
