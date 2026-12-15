import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import { type FakeApi, fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

const BOARDS = "/workspaces/workspace";

function apiWith(boards: ReturnType<typeof fixtureBoard>[]): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: boards }));
}

async function createBoard(name: string): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "New board" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Board name" }), {
    target: { value: name },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create board" }));
}

describe("WorkspaceBoardsPage", () => {
  it("lists the workspace's boards", async () => {
    renderApp(BOARDS, apiWith([fixtureBoard()]));

    const page = within(await screen.findByRole("main"));
    expect(page.getByRole("link", { name: "Launch plan" }).getAttribute("href")).toBe(
      "/boards/board",
    );
    expect(page.queryByText("No boards yet.")).toBeNull();
  });

  it("opens a new board once it is created", async () => {
    const board = fixtureBoard();
    const api = apiWith([])
      .on("POST /api/v1/workspaces/workspace/boards", () => json(board, 201))
      .on("GET /api/v1/boards/board", () => json(board));
    const router = renderApp(BOARDS, api);

    await createBoard("Launch plan");

    expect(await screen.findByRole("heading", { name: "Launch plan", level: 1 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/boards/board");
    expect(api.sent("POST")).toEqual([
      {
        method: "POST",
        path: "/api/v1/workspaces/workspace/boards",
        body: { name: "Launch plan" },
      },
    ]);
  });

  it("puts the button back, focused, when a new board is cancelled", async () => {
    renderApp(BOARDS, apiWith([]));

    fireEvent.click(await screen.findByRole("button", { name: "New board" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Board name" }), { key: "Escape" });

    const button = await screen.findByRole("button", { name: "New board" });
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says why a board could not be created and keeps the name", async () => {
    const api = apiWith([]).on("POST /api/v1/workspaces/workspace/boards", () =>
      problem({ status: 404, detail: "No workspace workspace." }),
    );
    renderApp(BOARDS, api);

    await createBoard("Launch plan");

    expect((await screen.findByRole("alert")).textContent).toBe("No workspace workspace.");
    expect(screen.getByRole("textbox", { name: "Board name" })).toHaveProperty(
      "value",
      "Launch plan",
    );
  });
});
