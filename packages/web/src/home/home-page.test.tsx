import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fixtureBoardSummary } from "@/boards/board-fixture";
import { ACCOUNT, preferenceValue } from "@/preferences/preferences";
import { type FakeApi, fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

const ACME = fixtureWorkspace({
  createdAt: "2026-01-01T00:00:00.000Z",
  lastActivityAt: "2026-03-01T00:00:00.000Z",
});
const LABS = fixtureWorkspace({
  id: "labs",
  name: "Labs",
  createdAt: "2026-02-01T00:00:00.000Z",
  lastActivityAt: "2026-02-01T00:00:00.000Z",
});

function apiWithTwoWorkspaces(): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [LABS, ACME] }))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoardSummary()] }))
    .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }));
}

async function page() {
  return within(await screen.findByRole("main"));
}

/** The names of the workspaces on the page, in order. */
async function shownWorkspaces(): Promise<string[]> {
  const list = (await page()).getByRole("list", { name: "Workspaces" });
  return within(list)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/workspaces/"))
    .map((link) => link.textContent?.slice(1) ?? "");
}

/** What the account keeps under `name`, of its own. */
function kept(api: FakeApi, name: string): string | undefined {
  return preferenceValue(api.preferences, { owner: ACCOUNT, name });
}

afterEach(() => {
  localStorage.clear();
});

describe("HomePage", () => {
  it("shows every workspace with its boards, the latest change first", async () => {
    renderApp("/", apiWithTwoWorkspaces());

    const main = await page();
    expect(await main.findByText("No boards yet.")).toBeDefined();
    const links = within(main.getByRole("list", { name: "Workspaces" }))
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["AAcme", "/workspaces/workspace"],
      ["Launch plan", "/boards/board"],
      ["LLabs", "/workspaces/labs"],
    ]);
    expect(main.getByRole("button", { name: "New workspace" })).toBeDefined();
  });

  it("lists a workspace's boards by their latest change", async () => {
    const board = fixtureBoardSummary();
    const boards = [
      ["Old", "2026-01-01T00:00:00.000Z"],
      ["Newest", "2026-03-01T00:00:00.000Z"],
      ["Middle", "2026-02-01T00:00:00.000Z"],
    ].map(([name = "", lastActivityAt = ""]) => ({
      ...board,
      id: name.toLowerCase(),
      name,
      lastActivityAt,
    }));
    renderApp(
      "/",
      apiWithTwoWorkspaces().on("GET /api/v1/workspaces/workspace/boards", () =>
        json({ items: boards }),
      ),
    );

    const main = await page();
    await main.findByText("Newest");
    const names = main
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href")?.startsWith("/boards/"))
      .map((link) => link.textContent);
    expect(names).toEqual(["Newest", "Middle", "Old"]);
  });

  it("opens the search with its key, but not behind a window", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    fireEvent.click((await page()).getByRole("button", { name: "New workspace" }));
    await screen.findByRole("dialog");
    expect(fireEvent.keyDown(document.body, { key: "f", ctrlKey: true })).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(fireEvent.keyDown(document.body, { key: "f", ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(
      screen.getByRole("searchbox", { name: "Search workspaces" }),
    );
  });

  it("searches workspaces and their boards, keeping the search in the URL", async () => {
    const router = renderApp("/", apiWithTwoWorkspaces());
    await (await page()).findByText("Launch plan");

    fireEvent.click(screen.getByRole("button", { name: "Search workspaces" }));
    const field = screen.getByRole("searchbox", { name: "Search workspaces" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "LAUNCH" } });

    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Acme"]));
    expect(router.state.location.search).toEqual({ q: "LAUNCH" });

    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Acme", "Labs"]));
    expect(router.state.location.search).toEqual({});
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search workspaces" }));
  });

  it("opens on the search in the URL, and says when nothing matches", async () => {
    renderApp("/?q=lab", apiWithTwoWorkspaces());

    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Labs"]));
    const field = screen.getByRole("searchbox", { name: "Search workspaces" });
    expect(field).toHaveProperty("value", "lab");

    fireEvent.change(field, { target: { value: "zebra " } });
    expect(await screen.findByText("No workspaces match “zebra”.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Acme", "Labs"]));
  });

  it("sorts as chosen, and remembers it", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    await (await page()).findByText("Launch plan");

    fireEvent.click(screen.getByRole("button", { name: "Sort by Modified, descending" }));
    const menu = await screen.findByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Creation date" }));
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Descending" }));

    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Labs", "Acme"]));
    expect(screen.getByRole("button", { name: "Sort by Created, descending" })).toBeDefined();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Ascending" }));
    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Acme", "Labs"]));
    expect(localStorage.getItem("kanbranch-home-sort")).toBe("created-asc");
  });

  it("pins a workspace to the top, whatever the sort, and keeps it on the account", async () => {
    const api = apiWithTwoWorkspaces();
    renderApp("/", api);
    await (await page()).findByText("Launch plan");

    fireEvent.click(screen.getByRole("button", { name: "Pin Labs to the top" }));
    expect(await shownWorkspaces()).toEqual(["Labs", "Acme"]);
    await waitFor(() => expect(kept(api, "pinned-workspaces")).toBe("labs"));
    expect(screen.getByRole("button", { name: "Sort by Modified, descending" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Unpin Labs" }));
    expect(await shownWorkspaces()).toEqual(["Acme", "Labs"]);
    await waitFor(() => expect(kept(api, "pinned-workspaces")).toBe(""));
  });

  it("shows the order the viewer dragged the workspaces into, kept on their account", async () => {
    localStorage.setItem("kanbranch-home-sort", "manual-desc");
    const api = apiWithTwoWorkspaces();
    api.preferences.push({
      name: "workspace-order",
      workspaceId: null,
      boardId: null,
      value: "labs,workspace",
      updatedAt: "2026-12-06T10:00:00.000Z",
    });
    renderApp("/", api);

    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Labs", "Acme"]));
    expect(screen.getByRole("button", { name: "Move Labs" })).toBeDefined();
    const sidebar = within(screen.getByRole("navigation", { name: "Workspaces" }));
    expect(sidebar.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "LLabs",
      "AAcme",
      "Launch plan",
    ]);
  });

  it("shows the order this browser kept before, while the account has none", async () => {
    localStorage.setItem("kanbranch-home-sort", "manual-desc");
    localStorage.setItem("kanbranch-home-order", "labs,workspace");
    renderApp("/", apiWithTwoWorkspaces());

    await waitFor(async () => expect(await shownWorkspaces()).toEqual(["Labs", "Acme"]));
  });

  it("starts the viewer's own order as what is on the page", async () => {
    localStorage.setItem("kanbranch-home-sort", "created-desc");
    const api = apiWithTwoWorkspaces();
    renderApp("/", api);
    await (await page()).findByText("Launch plan");

    fireEvent.click(screen.getByRole("button", { name: "Sort by Created, descending" }));
    const menu = await screen.findByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Custom order" }));

    await waitFor(() => expect(localStorage.getItem("kanbranch-home-sort")).toBe("manual-desc"));
    expect(await shownWorkspaces()).toEqual(["Labs", "Acme"]);
    await waitFor(() => expect(kept(api, "workspace-order")).toBe("labs,workspace"));
    expect(screen.getByRole("button", { name: "Sort by Custom" })).toBeDefined();
    const ascending = within(menu).getByRole("menuitemradio", { name: "Ascending" });
    expect(ascending.getAttribute("aria-disabled")).toBe("true");
  });

  it("shows a list instead of a grid, and remembers it", async () => {
    renderApp("/", apiWithTwoWorkspaces());
    const view = within(await screen.findByRole("group", { name: "View" }));
    expect(view.getByRole("button", { name: "Grid" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(view.getByRole("button", { name: "List" }));

    expect(view.getByRole("button", { name: "List" }).getAttribute("aria-pressed")).toBe("true");
    expect((await page()).getByRole("list", { name: "Workspaces" }).dataset.view).toBe("list");
    expect(localStorage.getItem("kanbranch-home-view")).toBe("list");
  });

  it("invites a new account to start with a workspace", async () => {
    renderApp("/", fakeApi());

    expect(await screen.findByText(/Start with one/)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Search workspaces" })).toBeNull();
  });

  it("says why the workspaces could not load", async () => {
    const api = fakeApi().on("GET /api/v1/workspaces", () =>
      problem({ status: 500, detail: "The database is away." }),
    );
    renderApp("/", api);

    expect((await screen.findByRole("alert")).textContent).toContain("The database is away.");
  });
});
