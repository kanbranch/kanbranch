import type { Board, Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import { type FakeApi, fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

/** A fake API whose workspace list grows as the app creates workspaces. */
function apiWith(workspaces: Workspace[], boards: Board[] = []): FakeApi {
  const api = fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: workspaces }))
    .on("POST /api/v1/workspaces", (body) => {
      const workspace = fixtureWorkspace({ id: "new", name: (body as { name: string }).name });
      workspaces.push(workspace);
      return json(workspace, 201);
    })
    .on("GET /api/v1/workspaces/new/boards", () => json({ items: [] }));
  for (const workspace of workspaces) {
    api.on(`GET /api/v1/workspaces/${workspace.id}/boards`, () => json({ items: boards }));
  }
  return api;
}

function nameField(label: string): HTMLElement {
  return screen.getByRole("textbox", { name: label });
}

describe("HomePage", () => {
  it("invites a new account to create its first workspace", async () => {
    const api = apiWith([]);
    renderApp("/", api);

    fireEvent.change(await screen.findByRole("textbox", { name: "Workspace name" }), {
      target: { value: " Acme " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));

    const workspace = await screen.findByRole("region", { name: "Acme" });
    expect(await within(workspace).findByText("No boards yet.")).toBeDefined();
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/workspaces", body: { name: "Acme" } },
    ]);
    expect(nameField("Workspace name")).toHaveProperty("value", "");
    expect(screen.queryByText(/Start with one/)).toBeNull();
  });

  it("opens a new board once it is created", async () => {
    const board = { ...fixtureBoard(), name: "Launch plan" };
    const api = apiWith([fixtureWorkspace()])
      .on("POST /api/v1/workspaces/workspace/boards", () => json(board, 201))
      .on("GET /api/v1/boards/board", () => json(board));
    const router = renderApp("/", api);

    fireEvent.change(await screen.findByRole("textbox", { name: "New board in Acme" }), {
      target: { value: "Launch plan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create board" }));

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

  it("says why a board could not be created and keeps the name", async () => {
    const api = apiWith([fixtureWorkspace()]).on("POST /api/v1/workspaces/workspace/boards", () =>
      problem({ status: 404, detail: "No workspace workspace." }),
    );
    renderApp("/", api);

    fireEvent.change(await screen.findByRole("textbox", { name: "New board in Acme" }), {
      target: { value: "Launch plan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create board" }));

    expect((await screen.findByRole("alert")).textContent).toBe("No workspace workspace.");
    expect(nameField("New board in Acme")).toHaveProperty("value", "Launch plan");
  });
});
