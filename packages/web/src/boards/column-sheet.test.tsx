import type { BoardDetail, Column } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";
import { columnOf, type NewColumn } from "./column-edits";

/** Puts `column` right before `beforeId` in `columns`, or last, as the API orders them. */
function place(columns: Column[], column: Column, beforeId: string | undefined): void {
  const index = columns.findIndex((candidate) => candidate.id === beforeId);
  columns.splice(index === -1 ? columns.length : index, 0, column);
}

/** A fake API serving the fixture board, which its column writes change. */
function apiFor(board: BoardDetail): FakeApi {
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("POST /api/v1/boards/board/columns", (body) => {
      const { name, category, beforeId } = body as NewColumn;
      const column: Column = { ...columnOf(board, "doing"), id: "review", name, category };
      place(board.columns, column, beforeId);
      return json(column, 201);
    })
    .on("PATCH /api/v1/columns/todo", (body) =>
      json(Object.assign(columnOf(board, "todo"), body as Partial<Column>)),
    )
    .on("POST /api/v1/columns/todo/move", (body) => {
      const todo = columnOf(board, "todo");
      board.columns.splice(board.columns.indexOf(todo), 1);
      place(board.columns, todo, (body as { beforeId?: string }).beforeId);
      return json(todo);
    })
    .on("DELETE /api/v1/columns/archive", () => {
      board.columns = board.columns.filter((column) => column.id !== "archive");
      return new Response(null, { status: 204 });
    });
}

/** The kanban's lanes, by name, in order. */
function laneNames(): (string | null)[] {
  return [...document.querySelectorAll('section[aria-labelledby^="column-"] h2')].map(
    (heading) => heading.textContent,
  );
}

async function openColumn(name: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Settings of column ${name}` }));
  return screen.findByRole("dialog", { name: "Column settings" });
}

describe("ColumnSheet", () => {
  it("adds a column ahead of the later categories", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    fireEvent.click(await screen.findByRole("button", { name: "Add column" }));
    const sheet = await screen.findByRole("dialog", { name: "New column" });
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Name" }), {
      target: { value: "Review " },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Add column" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(laneNames()).toEqual(["To do", "In progress", "Review", "Done", "Archive"]);
    expect(api.sent("POST")).toEqual([
      {
        method: "POST",
        path: "/api/v1/boards/board/columns",
        body: { name: "Review", category: "active", beforeId: "done" },
      },
    ]);
  });

  it("renames a column and changes its category, sending only what changed", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await openColumn("To do");
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Name" }), {
      target: { value: "Backlog" },
    });
    fireEvent.click(within(sheet).getByRole("radio", { name: /^In progress/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Backlog", level: 2 })).toBeDefined();
    expect(api.sent("PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/columns/todo",
        body: { name: "Backlog", category: "active" },
      },
    ]);
  });

  it("moves a column right at once", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await openColumn("To do");
    expect(within(sheet).getByRole("button", { name: "Move left" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(within(sheet).getByRole("button", { name: "Move right" }));

    await waitFor(() => expect(laneNames()).toEqual(["In progress", "To do", "Done", "Archive"]));
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/columns/todo/move", body: { beforeId: "done" } },
    ]);
  });

  it("deletes an empty column after asking", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await openColumn("Archive");
    fireEvent.click(within(sheet).getByRole("button", { name: "Delete column" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Archive?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete column" }));

    await waitFor(() => expect(laneNames()).toEqual(["To do", "In progress", "Done"]));
    expect(api.sent("DELETE")).toEqual([
      { method: "DELETE", path: "/api/v1/columns/archive", body: undefined },
    ]);
  });

  it("explains why a column with cards can't be deleted", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    const sheet = await openColumn("To do");

    expect(within(sheet).getByText("It holds 3 cards. Move or delete them first.")).toBeDefined();
    expect(within(sheet).queryByRole("button", { name: "Delete column" })).toBeNull();
  });
});
