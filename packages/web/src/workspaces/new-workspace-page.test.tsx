import type { Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const LABS = fixtureWorkspace({ id: "labs", name: "Labs" });

function apiWithLabs() {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [LABS] }))
    .on("GET /api/v1/workspaces/labs", () => json(LABS))
    .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }));
}

describe("NewWorkspacePage", () => {
  it("opens the workspace it makes", async () => {
    const workspaces: Workspace[] = [];
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: workspaces }))
      .on("POST /api/v1/workspaces", (body) => {
        const workspace = fixtureWorkspace({ id: "acme", name: (body as { name: string }).name });
        workspaces.push(workspace);
        return json(workspace, 201);
      })
      .on("GET /api/v1/workspaces/acme", () => json(workspaces[0]))
      .on("GET /api/v1/workspaces/acme/boards", () => json({ items: [] }));
    const router = renderApp("/workspaces/new", api);

    fireEvent.change(await screen.findByRole("textbox", { name: "Workspace name" }), {
      target: { value: " Acme " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/acme");
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/workspaces", body: { name: "Acme" } },
    ]);
  });

  it.each([
    ["its X", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["Escape", () => fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" })],
  ])("goes back to the page before with %s", async (_way, cancel) => {
    const router = renderApp("/workspaces/labs", apiWithLabs());
    fireEvent.click(await screen.findByRole("link", { name: "New workspace" }));
    await screen.findByRole("textbox", { name: "Workspace name" });

    cancel();

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/labs");
  });

  it("goes home when there is no page before", async () => {
    const router = renderApp("/workspaces/new", apiWithLabs());

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
