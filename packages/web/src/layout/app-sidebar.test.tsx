import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureBoard, fixtureBoardSummary } from "@/boards/board-fixture";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const ACME = fixtureWorkspace();
const LABS = fixtureWorkspace({ id: "labs", name: "Labs" });

function apiWithTwoWorkspaces(): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [ACME, LABS] }))
    .on("GET /api/v1/workspaces/workspace", () => json(ACME))
    .on("GET /api/v1/workspaces/labs", () => json(LABS))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoardSummary()] }))
    .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }))
    .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
}

async function workspaceNav() {
  return within(await screen.findByRole("navigation", { name: "Workspaces" }));
}

afterEach(() => {
  localStorage.clear();
});

describe("AppSidebar", () => {
  it("goes to boards, workspaces and back home", async () => {
    const router = renderApp("/", apiWithTwoWorkspaces());
    const nav = await workspaceNav();

    fireEvent.click(await nav.findByRole("link", { name: "Launch plan" }));
    expect(await screen.findByRole("heading", { name: "Launch plan", level: 1 })).toBeDefined();
    expect(nav.getByRole("link", { name: "Launch plan" }).getAttribute("aria-current")).toBe(
      "page",
    );

    fireEvent.click(nav.getByRole("link", { name: "Labs" }));
    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/labs");

    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    expect(await screen.findByRole("heading", { name: "Workspaces", level: 1 })).toBeDefined();
  });

  it("hides a workspace's boards, which the account keeps, and shows them again", async () => {
    const api = apiWithTwoWorkspaces();
    renderApp("/boards/board", api);
    const nav = await workspaceNav();
    await nav.findByRole("link", { name: "Launch plan" });
    expect(nav.getByRole("link", { name: "Acme" }).hasAttribute("data-active")).toBe(false);

    fireEvent.click(nav.getByRole("button", { name: "Hide the boards of Acme" }));

    expect(nav.queryByRole("link", { name: "Launch plan" })).toBeNull();
    // The workspace stands in for the open board.
    expect(nav.getByRole("link", { name: "Acme" }).hasAttribute("data-active")).toBe(true);
    await waitFor(() =>
      expect(api.sent("PUT")).toMatchObject([
        {
          path: "/api/v1/workspaces/workspace/preferences/sidebar-hides-boards",
          body: { value: "true" },
        },
      ]),
    );

    cleanup();
    renderApp("/boards/board", api);
    const navLater = await workspaceNav();
    fireEvent.click(await navLater.findByRole("button", { name: "Show the boards of Acme" }));
    expect(navLater.getByRole("link", { name: "Launch plan" })).toBeDefined();
  });

  it("offers to hide boards only where there are some, and not in the rail", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    const nav = await workspaceNav();
    await nav.findByRole("button", { name: "Hide the boards of Acme" });
    expect(nav.queryByRole("button", { name: "Hide the boards of Labs" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(
      (await workspaceNav()).queryByRole("button", { name: "Hide the boards of Acme" }),
    ).toBeNull();
  });

  it("collapses to a rail of icons, with each workspace as its initial", async () => {
    renderApp("/boards/board", apiWithTwoWorkspaces());
    expect(await (await workspaceNav()).findByRole("link", { name: "Launch plan" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    const nav = await workspaceNav();
    expect(nav.queryByRole("link", { name: "Launch plan" })).toBeNull();
    expect(nav.getByRole("link", { name: "Labs" }).textContent).toBe("L");
    // The workspace stands in for its boards, the open one's included.
    expect(nav.getByRole("link", { name: "Acme" }).hasAttribute("data-active")).toBe(true);
    expect(nav.getByRole("link", { name: "Labs" }).hasAttribute("data-active")).toBe(false);
    expect(nav.getByRole("button", { name: "New workspace" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Home" })).toBeDefined();
  });

  it("expands from a click on an empty part, not on its links and buttons", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    fireEvent.click(await screen.findByRole("button", { name: "Collapse sidebar" }));

    fireEvent.click(screen.getByRole("button", { name: "Ada" }));
    fireEvent.click((await workspaceNav()).getByRole("link", { name: "Labs" }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeDefined();

    fireEvent.click(screen.getByRole("navigation", { name: "Workspaces" }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeDefined();

    fireEvent.click(screen.getByRole("navigation", { name: "Workspaces" }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeDefined();
  });

  it("collapses and expands with Ctrl+B", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    await screen.findByRole("button", { name: "Collapse sidebar" });

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeDefined();

    fireEvent.keyDown(window, { key: "b", metaKey: true });
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeDefined();
  });

  it("stays collapsed on the next visit", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    fireEvent.click(await screen.findByRole("button", { name: "Collapse sidebar" }));
    expect(screen.queryByRole("button", { name: "Collapse sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeDefined();

    renderApp("/", apiWithTwoWorkspaces());
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Expand sidebar" })).toHaveLength(2),
    );
  });
});
