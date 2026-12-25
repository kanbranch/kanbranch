import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureBoard, fixtureBoardSummary } from "@/boards/board-fixture";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

function apiWithBoard(): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoardSummary()] }))
    .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
}

async function openMenu(name: string) {
  const bar = await screen.findByRole("navigation", { name: "Main" });
  fireEvent.click(await within(bar).findByRole("button", { name }));
  return within(await screen.findByRole("menu"));
}

beforeEach(() => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((media) =>
    Object.assign(matchMedia(media), { matches: media === "(width < 48rem)" }),
  );
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("AppFootBar", () => {
  it("takes the sidebar's place on phones, and leads to boards and home", async () => {
    const router = renderApp("/", apiWithBoard());

    const menu = await openMenu("Workspaces");
    expect(screen.queryByRole("button", { name: "Collapse sidebar" })).toBeNull();
    expect(menu.getByRole("menuitem", { name: /Acme/ })).toBeDefined();
    fireEvent.click(await menu.findByRole("menuitem", { name: "Launch plan" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/boards/board"));

    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("makes a workspace from its Workspaces menu", async () => {
    renderApp("/", apiWithBoard());

    const menu = await openMenu("Workspaces");
    fireEvent.click(menu.getByRole("menuitem", { name: "New workspace" }));

    expect(await screen.findByRole("dialog", { name: "New workspace" })).toBeDefined();
  });

  it("opens the settings from its Account menu, and closes them on going somewhere", async () => {
    renderApp("/boards/board", apiWithBoard());

    const menu = await openMenu("Account");
    expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeDefined();
    fireEvent.click(menu.getByRole("menuitem", { name: "Settings" }));
    expect(await screen.findByRole("dialog", { name: "Settings" })).toBeDefined();

    fireEvent.click(screen.getByRole("link", { name: "Home" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
  });
});
