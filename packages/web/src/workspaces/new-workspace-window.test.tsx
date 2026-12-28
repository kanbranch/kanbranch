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

/** Opens the window and picks a file holding `text` to import. */
async function pickFile(text: string): Promise<void> {
  await screen.findByRole("main");
  fireEvent.click(sidebarButton());
  fireEvent.change(await screen.findByLabelText("Exported workspace"), {
    target: { files: [new File([text], "acme.json", { type: "application/json" })] },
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

  it("makes a workspace from an exported file, and opens it", async () => {
    const data = { format: "kanbranch-workspace", version: 1 };
    const api = apiWithLabs().on("POST /api/v1/workspaces/import", () => json(LABS, 201));
    const router = renderApp("/", api);

    await pickFile(JSON.stringify(data));

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspaces/labs"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.sent("POST")).toEqual([
      { method: "POST", path: "/api/v1/workspaces/import", body: data },
    ]);
  });

  it("says what is wrong with a file it can't import, and stays open", async () => {
    const issues = [
      { path: "boards.0", message: "Card #1 requires #2, which is not on its board." },
      { path: "boards.1", message: "Another." },
    ];
    const api = apiWithLabs().on("POST /api/v1/workspaces/import", () =>
      json({ type: "about:blank", title: "Bad Request", status: 400, issues }, 400),
    );
    renderApp("/", api);

    await pickFile("not json");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "acme.json is not a workspace exported by KanBranch.",
    );
    expect(api.sent("POST")).toEqual([]);

    fireEvent.change(screen.getByLabelText("Exported workspace"), {
      target: { files: [new File(["{}"], "acme.json")] },
    });
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Card #1 requires #2, which is not on its board. (in boards.0) There are more problems.",
      ),
    );
    expect(screen.getByRole("dialog", { name: "New workspace" })).toBeDefined();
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
