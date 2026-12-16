import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

/** A screen narrower than Tailwind's `md`. */
function onNarrowScreen(): void {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((media) =>
    Object.assign(matchMedia(media), { matches: media === "(width < 48rem)" }),
  );
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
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

  it("opens over the page on narrow screens, until the viewer goes somewhere", async () => {
    onNarrowScreen();
    const router = renderApp("/", apiWithTwoWorkspaces());

    fireEvent.click(await screen.findByRole("button", { name: "Expand sidebar" }));
    fireEvent.click(await (await workspaceNav()).findByRole("link", { name: "Launch plan" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/boards/board"));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeDefined();
    expect(localStorage.length).toBe(0);
  });

  it("goes back to a rail on narrow screens when the viewer presses outside it", async () => {
    onNarrowScreen();
    renderApp("/", apiWithTwoWorkspaces());

    fireEvent.click(await screen.findByRole("button", { name: "Expand sidebar" }));
    fireEvent.pointerDown(screen.getByRole("link", { name: "Home" }));
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeDefined();

    fireEvent.pointerDown(await screen.findByRole("heading", { name: "Workspaces", level: 1 }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeDefined();
  });
});
