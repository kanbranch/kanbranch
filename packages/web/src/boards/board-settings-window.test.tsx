import type { Board, BoardDetail, Scale } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  type FakeApi,
  fakeApi,
  fixtureWorkspace,
  json,
  problem,
  renderApp,
  stubReactFlowApis,
} from "@/testing";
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
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

function settingsButton(): Promise<HTMLElement> {
  return screen.findByRole("button", { name: "Board settings" });
}

async function openSettings(): Promise<HTMLElement> {
  fireEvent.click(await settingsButton());
  return screen.findByRole("dialog", { name: "Board settings" });
}

/** The board's own copy of `scale`, each level's id its name in lowercase after "own-". */
function ownCopy(scale: Scale, names = scale.levels.map((level) => level.name)): Scale {
  return {
    ...scale,
    id: `own-${scale.kind}`,
    boardId: "board",
    levels: names.map((name, index) => ({
      id: `own-${name.toLowerCase()}`,
      name,
      color: "gray",
      position: `a${index}`,
    })),
  };
}

async function expectClosed(): Promise<void> {
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("BoardSettingsWindow", () => {
  it("renames the board on Enter", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const name = within(await openSettings()).getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Q3 launch " } });
    fireEvent.submit(name);

    expect(await screen.findByRole("heading", { name: "Q3 launch", level: 1 })).toBeDefined();
    await waitFor(() => expect(name).toHaveProperty("value", "Q3 launch"));
    expect(api.sent("PATCH")).toEqual([
      { method: "PATCH", path: "/api/v1/boards/board", body: { name: "Q3 launch" } },
    ]);
  });

  it("keeps a name the API refuses, with the reason", async () => {
    const api = apiFor(fixtureBoard()).on("PATCH /api/v1/boards/board", () =>
      problem({ status: 400, detail: "That name is taken." }),
    );
    renderApp("/boards/board", api);

    const window = within(await openSettings());
    const name = window.getByRole("textbox", { name: "Name" });
    fireEvent.change(name, { target: { value: "Q3 launch" } });
    fireEvent.submit(name);

    expect((await window.findByRole("alert")).textContent).toBe("That name is taken.");
    expect(await screen.findByRole("heading", { name: "Launch plan", level: 1 })).toBeDefined();
    expect(name).toHaveProperty("value", "Q3 launch");
  });

  it("changes the lock policy as soon as another is chosen", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const window = within(await openSettings());
    fireEvent.click(window.getByRole("radio", { name: /^Warn/ }));

    await waitFor(() =>
      expect(api.sent("PATCH")).toEqual([
        { method: "PATCH", path: "/api/v1/boards/board", body: { lockPolicy: "warn" } },
      ]),
    );
    expect(window.getByRole("radio", { name: /^Warn/ }).ariaChecked).toBe("true");
  });

  it("gives the board levels of its own, which it then edits", async () => {
    const board = fixtureBoard();
    const api = apiFor(board).on("PUT /api/v1/boards/board/scales/priority", () => {
      board.scales.priority = ownCopy(board.scales.priority);
      return json(board.scales.priority, 201);
    });
    renderApp("/boards/board", api);

    const window = within(await openSettings());
    const priority = window.getByRole("region", { name: "Priority" });
    expect(within(priority).getByText("The workspace's: Low, Medium, High, Urgent.")).toBeDefined();
    fireEvent.click(
      await within(priority).findByRole("button", { name: "Use own levels for priority" }),
    );

    await window.findByRole("button", { name: "Use workspace's levels for priority" });
    expect(api.sent("PUT").map(({ path }) => path)).toEqual([
      "/api/v1/boards/board/scales/priority",
    ]);
    const levels = within(window.getByRole("region", { name: "Priority" }));
    expect(levels.getByText("This board's own, apart from the workspace's.")).toBeDefined();
    expect(levels.getByRole("button", { name: "Delete level Urgent" })).toBeDefined();
    expect(levels.getByRole("textbox", { name: "New priority level" })).toBeDefined();
    expect(window.getByRole("button", { name: "Use own levels for complexity" })).toBeDefined();
  });

  it("goes back to the workspace's levels, saying which cards lose theirs", async () => {
    const board = fixtureBoard();
    const shared = board.scales.priority;
    board.scales.priority = ownCopy(shared, ["low", "Important"]);
    const ratings: Record<string, string> = { spec: "own-important", repo: "own-low" };
    board.cards = board.cards.map((card) => ({ ...card, priorityId: ratings[card.id] ?? null }));
    const api = apiFor(board)
      .on("GET /api/v1/workspaces/workspace/scales", () =>
        json({ items: [shared, board.scales.complexity] }),
      )
      .on("DELETE /api/v1/boards/board/scales/priority", () => {
        board.scales.priority = shared;
        return new Response(null, { status: 204 });
      });
    renderApp("/boards/board", api);

    const window = within(await openSettings());
    fireEvent.click(
      await window.findByRole("button", { name: "Use workspace's levels for priority" }),
    );
    const question = await screen.findByRole("alertdialog", {
      name: "Use the workspace's priority levels?",
    });
    await within(question).findByText(
      "This board's own priority levels are deleted. 1 card rated Important loses its level: the workspace's have none by that name.",
    );
    expect(api.sent("DELETE")).toEqual([]);
    fireEvent.click(within(question).getByRole("button", { name: "Use workspace's levels" }));

    expect(await window.findByText("The workspace's: Low, Medium, High, Urgent.")).toBeDefined();
    expect(api.sent("DELETE").map(({ path }) => path)).toEqual([
      "/api/v1/boards/board/scales/priority",
    ]);
  });

  it("shows members the board's levels without letting them change them", async () => {
    const board = fixtureBoard();
    board.scales.complexity = ownCopy(board.scales.complexity, ["Small", "Big"]);
    const api = apiFor(board).on("GET /api/v1/workspaces/workspace", () =>
      json(fixtureWorkspace({ role: "member" })),
    );
    renderApp("/boards/board", api);

    const window = within(await openSettings());
    expect(await window.findByText("Only owners and admins can change the levels.")).toBeDefined();
    expect(window.getByText("The workspace's: Low, Medium, High, Urgent.")).toBeDefined();
    const complexity = within(window.getByRole("region", { name: "Complexity" }));
    expect(complexity.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Small",
      "Big",
    ]);
    expect(window.queryByRole("button", { name: /^Use / })).toBeNull();
    expect(window.queryByRole("button", { name: /^Delete level/ })).toBeNull();
  });

  it("closes with the button that opened it", async () => {
    renderApp("/boards/board", apiFor(fixtureBoard()));

    await openSettings();
    expect((await settingsButton()).ariaPressed).toBe("true");
    fireEvent.click(await settingsButton());

    await expectClosed();
    expect((await settingsButton()).ariaPressed).toBe("false");
  });

  it("stays open between the board's views and closes on leaving the board", async () => {
    stubReactFlowApis();
    const router = renderApp("/boards/board", apiFor(fixtureBoard()));

    const window = await openSettings();
    fireEvent.click(screen.getByRole("link", { name: "Tree" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/boards/board/tree"));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Tree" }).getAttribute("aria-current")).toBe("page"),
    );
    expect(screen.getByRole("dialog", { name: "Board settings" })).toBe(window);

    await router.navigate({ to: "/" });
    await expectClosed();
  });

  it("deletes the board once its name is typed, then goes to its workspace", async () => {
    const api = apiFor(fixtureBoard()).on(
      "DELETE /api/v1/boards/board",
      () => new Response(null, { status: 204 }),
    );
    const router = renderApp("/boards/board", api);

    const window = await openSettings();
    fireEvent.click(within(window).getByRole("button", { name: "Delete board" }));
    const question = await screen.findByRole("alertdialog", { name: "Delete Launch plan?" });
    expect(within(question).getByText(/5 cards/)).toBeDefined();
    const confirm = within(question).getByRole("button", { name: "Delete board" });
    fireEvent.click(confirm);
    expect(api.sent("DELETE")).toEqual([]);
    fireEvent.change(
      within(question).getByRole("textbox", { name: "Type Launch plan to confirm." }),
      { target: { value: "Launch plan" } },
    );
    fireEvent.click(confirm);

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspaces/workspace"));
    await expectClosed();
    const sent = api.requests.map(({ method, path }) => `${method} ${path}`);
    const afterDelete = sent.slice(sent.indexOf("DELETE /api/v1/boards/board") + 1);
    expect(afterDelete).not.toContain("GET /api/v1/boards/board");
  });
});
