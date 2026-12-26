import type { BoardSummary } from "@kanbranch/api-client";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureBoard, fixtureBoardSummary } from "@/boards/board-fixture";
import { type AccountPreference, preferenceValue } from "@/preferences/preferences";
import { type FakeApi, fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

const BOARDS = "/workspaces/workspace";

function apiWith(boards: BoardSummary[]): FakeApi {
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

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("WorkspaceBoardsPage", () => {
  it("lists the workspace's boards with how much they hold", async () => {
    renderApp(BOARDS, apiWith([fixtureBoardSummary()]));

    const page = within(await screen.findByRole("main"));
    const link = page.getByRole("link", { name: "Launch plan" });
    expect(link.getAttribute("href")).toBe("/boards/board");
    expect(link.closest("li")?.textContent).toContain("4 columns · 5 cards · 1 done");
    expect(page.queryByText("No boards yet.")).toBeNull();
  });

  it("shows the workspace's name and how many members and agents it has in its bar", async () => {
    const api = apiWith([])
      .on("GET /api/v1/workspaces/workspace/members", () =>
        json({
          items: [
            { userId: "ada", name: "Ada", email: "ada@example.com", role: "owner", joinedAt: "" },
          ],
        }),
      )
      .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [] }));
    renderApp(BOARDS, api);

    expect(await screen.findByRole("heading", { name: "Acme", level: 1 })).toBeDefined();
    const nav = within(screen.getByRole("navigation", { name: "Workspace" }));
    expect(await nav.findByRole("button", { name: "Members, 1" })).toBeDefined();
    expect(await nav.findByRole("button", { name: "Agents, 0" })).toBeDefined();
    expect(nav.getByRole("button", { name: "Workspace settings" })).toBeDefined();
  });

  it("shows the workspace's description above its boards, which members can't change", async () => {
    const workspace = fixtureWorkspace({ role: "member", description: "Ship **by Friday**." });
    renderApp(
      BOARDS,
      apiWith([fixtureBoardSummary()]).on("GET /api/v1/workspaces/workspace", () =>
        json(workspace),
      ),
    );

    const description = await screen.findByRole("region", { name: "Description" });
    expect(within(description).getByText("by Friday").tagName).toBe("STRONG");
    expect(screen.queryByRole("button", { name: "Edit description" })).toBeNull();
  });

  it("offers to show the rest of a description only when it is cut off", async () => {
    const scrollHeight = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(0);
    const workspace = fixtureWorkspace({ description: "# Acme\n\nOur plans." });
    const api = () => apiWith([]).on("GET /api/v1/workspaces/workspace", () => json(workspace));
    renderApp(BOARDS, api());
    const short = within(await screen.findByRole("region", { name: "Description" }));
    expect(short.getByRole("heading", { name: "Acme" })).toBeDefined();
    expect(short.queryByRole("button", { name: "Show more" })).toBeNull();
    cleanup();

    scrollHeight.mockReturnValue(500);
    renderApp(BOARDS, api());
    const more = await screen.findByRole("button", { name: "Show more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    const less = screen.getByRole("button", { name: "Show less" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(less);
    expect(screen.getByRole("button", { name: "Show more" })).toBeDefined();
  });

  it("lets owners add a description in place, and Escape leave it as it was", async () => {
    let workspace = fixtureWorkspace();
    const api = apiWith([])
      .on("GET /api/v1/workspaces/workspace", () => json(workspace))
      .on("PATCH /api/v1/workspaces/workspace", (body) => {
        workspace = { ...workspace, ...(body as { description: string }) };
        return json(workspace);
      });
    renderApp(BOARDS, api);

    fireEvent.click(await screen.findByRole("button", { name: "Add a description" }));
    const field = screen.getByRole("textbox", { name: "Description" });
    await waitFor(() => expect(document.activeElement).toBe(field));
    fireEvent.keyDown(field, { key: "Escape" });
    const add = await screen.findByRole("button", { name: "Add a description" });
    await waitFor(() => expect(document.activeElement).toBe(add));

    fireEvent.click(add);
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Our *plans*." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const description = await screen.findByRole("region", { name: "Description" });
    expect(within(description).getByText("plans").tagName).toBe("EM");
    expect(api.sent("PATCH").map(({ body }) => body)).toEqual([{ description: "Our *plans*." }]);
    expect(screen.getByRole("button", { name: "Edit description" })).toBeDefined();
  });

  it("searches the boards by name and keeps the search in the URL", async () => {
    const other = { ...fixtureBoardSummary(), id: "other", name: "Hiring" };
    const router = renderApp(BOARDS, apiWith([fixtureBoardSummary(), other]));

    await screen.findByRole("button", { name: "Search boards" });
    fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search boards" }), {
      target: { value: "hir" },
    });

    const page = within(screen.getByRole("main"));
    await waitFor(() => expect(page.queryByRole("link", { name: "Launch plan" })).toBeNull());
    expect(page.getByRole("link", { name: "Hiring" })).toBeDefined();
    expect(router.state.location.search).toEqual({ q: "hir" });

    fireEvent.change(screen.getByRole("searchbox", { name: "Search boards" }), {
      target: { value: "nothing" },
    });
    expect(await page.findByText("No boards match “nothing”.")).toBeDefined();
  });

  it("pins a board to the top in this workspace, and keeps it on the account", async () => {
    const older = { ...fixtureBoardSummary(), id: "older", name: "Hiring" };
    older.lastActivityAt = "2026-01-01T00:00:00.000Z";
    const api = apiWith([older, fixtureBoardSummary()]);
    renderApp(BOARDS, api);
    const shownBoards = async () =>
      within(await screen.findByRole("list", { name: "Boards" }))
        .getAllByRole("link")
        .map((link) => link.textContent);
    expect(await shownBoards()).toEqual(["Launch plan", "Hiring"]);

    fireEvent.click(screen.getByRole("button", { name: "Pin Hiring to the top" }));

    expect(await shownBoards()).toEqual(["Hiring", "Launch plan"]);
    const pinned: AccountPreference = {
      owner: { kind: "workspace", workspaceId: "workspace" },
      name: "pinned-boards",
    };
    await waitFor(() => expect(preferenceValue(api.preferences, pinned)).toBe("older"));
  });

  it("shows the boards as a list, in every workspace", async () => {
    renderApp(BOARDS, apiWith([fixtureBoardSummary()]));
    const view = within(await screen.findByRole("group", { name: "View" }));

    fireEvent.click(view.getByRole("button", { name: "List" }));

    expect(screen.getByRole("list", { name: "Boards" }).dataset.view).toBe("list");
    expect(localStorage.getItem("kanbranch-boards-view")).toBe("list");
    expect(screen.getByRole("button", { name: "Sort by Modified, descending" })).toBeDefined();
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
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.sent("POST")).toEqual([
      {
        method: "POST",
        path: "/api/v1/workspaces/workspace/boards",
        body: { name: "Launch plan" },
      },
    ]);
  });

  it("makes new boards in a window, which Escape closes", async () => {
    renderApp(BOARDS, apiWith([]));
    const button = await screen.findByRole("button", { name: "New board" });

    fireEvent.click(button);
    const field = within(screen.getByRole("dialog", { name: "New board" })).getByRole("textbox", {
      name: "Board name",
    });
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(field, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(button.getAttribute("aria-expanded")).toBe("false");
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
