import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

function apiWithWorkspace() {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [] }));
}

async function header() {
  return within(await screen.findByRole("banner"));
}

describe("WorkspaceHeader", () => {
  it("leads to the workspace's other pages from its menu, and back by their path", async () => {
    const router = renderApp("/workspaces/workspace", apiWithWorkspace());

    fireEvent.click((await header()).getByRole("button", { name: "More of Acme" }));
    const menu = await screen.findByRole("menu");
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Members", "Agents", "Settings"]);

    fireEvent.click(within(menu).getByRole("menuitem", { name: "Agents" }));
    expect(await screen.findByRole("heading", { name: "Agents", level: 1 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace/agents");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    expect((await header()).getByText("Agents").parentElement?.textContent).toBe("Acme/Agents");
    fireEvent.click((await header()).getByRole("link", { name: "Acme" }));
    expect(await screen.findByRole("heading", { name: "Boards", level: 1 })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Back to boards" })).toBeNull();
  });

  it.each([
    ["its X", () => fireEvent.click(screen.getByRole("button", { name: "Back to boards" }))],
    ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
  ])("goes back to the boards with %s", async (_way, close) => {
    const router = renderApp("/workspaces/workspace/settings", apiWithWorkspace());
    await screen.findByRole("heading", { name: "Settings", level: 1 });

    close();

    expect(await screen.findByRole("heading", { name: "Boards", level: 1 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
  });

  it("leaves Escape to a dialog over the page", async () => {
    const router = renderApp("/workspaces/workspace/settings", apiWithWorkspace());
    fireEvent.click(await screen.findByRole("button", { name: "Delete workspace" }));
    const dialog = await screen.findByRole("alertdialog");

    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(router.state.location.pathname).toBe("/workspaces/workspace/settings");
  });
});
