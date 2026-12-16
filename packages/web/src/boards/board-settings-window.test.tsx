import type { Board, BoardDetail } from "@kanbranch/api-client";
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

  it("deletes the board after asking, then goes to its workspace", async () => {
    const api = apiFor(fixtureBoard()).on(
      "DELETE /api/v1/boards/board",
      () => new Response(null, { status: 204 }),
    );
    const router = renderApp("/boards/board", api);

    const window = await openSettings();
    fireEvent.click(within(window).getByRole("button", { name: "Delete board" }));
    const question = await screen.findByRole("alertdialog", { name: "Delete Launch plan?" });
    expect(within(question).getByText(/5 cards/)).toBeDefined();
    expect(api.sent("DELETE")).toEqual([]);
    fireEvent.click(within(question).getByRole("button", { name: "Delete board" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspaces/workspace"));
    await expectClosed();
    const sent = api.requests.map(({ method, path }) => `${method} ${path}`);
    const afterDelete = sent.slice(sent.indexOf("DELETE /api/v1/boards/board") + 1);
    expect(afterDelete).not.toContain("GET /api/v1/boards/board");
  });
});
