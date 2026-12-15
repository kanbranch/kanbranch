import type { Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const LABS = fixtureWorkspace({ id: "labs", name: "Labs" });

function apiWithLabs() {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [LABS] }))
    .on("GET /api/v1/workspaces/labs", () => json(LABS))
    .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }));
}

function sidebarButton(): HTMLElement {
  return within(screen.getByRole("navigation", { name: "Workspaces" })).getByRole("button", {
    name: "New workspace",
  });
}

describe("NewWorkspaceWindow", () => {
  it("opens from the home page, and opens the workspace it makes", async () => {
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
    const router = renderApp("/", api);

    const main = within(await screen.findByRole("main"));
    fireEvent.click(await main.findByRole("button", { name: "New workspace" }));
    const field = within(screen.getByRole("dialog", { name: "New workspace" })).getByRole(
      "textbox",
      { name: "Workspace name" },
    );
    await waitFor(() => expect(document.activeElement).toBe(field));
    fireEvent.change(field, { target: { value: " Acme " } });
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/acme");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/workspaces", body: { name: "Acme" } },
    ]);
  });

  it.each([
    ["its X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["Escape", () => fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" })],
  ])("opens from the sidebar over the page, which stays when %s closes it", async (_way, close) => {
    const router = renderApp("/workspaces/labs", apiWithLabs());
    await screen.findByText("No boards yet.");

    fireEvent.click(sidebarButton());
    expect(screen.getByRole("dialog", { name: "New workspace" })).toBeDefined();
    expect(sidebarButton().getAttribute("aria-expanded")).toBe("true");

    close();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sidebarButton().getAttribute("aria-expanded")).toBe("false");
    expect(router.state.location.pathname).toBe("/workspaces/labs");
  });

  it("takes the place of the settings window", async () => {
    renderApp("/workspaces/labs", apiWithLabs());
    fireEvent.click(await screen.findByRole("button", { name: "Ada" }));
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeDefined();

    fireEvent.click(sidebarButton());

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "New workspace" })).toBeDefined();
  });
});
