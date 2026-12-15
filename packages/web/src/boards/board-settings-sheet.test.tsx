import type { Board, BoardDetail } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";

/** A fake API serving the fixture board, which board updates change. */
function apiFor(board: BoardDetail): FakeApi {
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("PATCH /api/v1/boards/board", (body) => {
      Object.assign(board, body);
      const { columns: _columns, cards: _cards, dependencies: _dependencies, ...updated } = board;
      return json(updated satisfies Board);
    })
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

async function openSettings(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Board settings" }));
  return screen.findByRole("dialog", { name: "Board settings" });
}

describe("BoardSettingsSheet", () => {
  it("renames the board and changes its lock policy", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await openSettings();
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Name" }), {
      target: { value: "Q3 launch " },
    });
    fireEvent.click(within(sheet).getByRole("radio", { name: /^Warn/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Q3 launch", level: 1 })).toBeDefined();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/boards/board",
        body: { name: "Q3 launch", lockPolicy: "warn" },
      },
    ]);
  });

  it("sends only what changed", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await openSettings();
    fireEvent.click(within(sheet).getByRole("radio", { name: /^Warn/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(api.sent("PATCH")).toHaveLength(1));
    expect(api.sent("PATCH")[0]?.body).toEqual({ lockPolicy: "warn" });
  });

  it("deletes the board after asking, then goes to its workspace", async () => {
    const api = apiFor(fixtureBoard()).on(
      "DELETE /api/v1/boards/board",
      () => new Response(null, { status: 204 }),
    );
    const router = renderApp("/boards/board", api);

    const sheet = await openSettings();
    fireEvent.click(within(sheet).getByRole("button", { name: "Delete board" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Launch plan?" });
    expect(within(dialog).getByText(/5 cards/)).toBeDefined();
    expect(api.sent("PATCH")).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete board" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspaces/workspace"));
    expect(api.sent("DELETE")).toEqual([
      { method: "DELETE", path: "/api/v1/boards/board", body: undefined },
    ]);
  });
});
