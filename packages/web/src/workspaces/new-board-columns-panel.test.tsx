import type { ColumnPreset, Workspace, WorkspaceRole } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

/** A fake API whose workspace, where the viewer is `role`, saves what it is sent. */
function apiFor(role: WorkspaceRole): { api: FakeApi; workspace: Workspace } {
  const workspace = fixtureWorkspace({ role });
  const api = fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("PATCH /api/v1/workspaces/workspace", (body) => {
      const { newBoardColumns } = body as { newBoardColumns: ColumnPreset[] | null };
      workspace.newBoardColumns = newBoardColumns ?? fixtureWorkspace().newBoardColumns;
      return json(workspace);
    });
  return { api, workspace };
}

async function openColumns(): Promise<HTMLElement> {
  const bar = within(await screen.findByRole("navigation", { name: "Workspace" }));
  fireEvent.click(await bar.findByRole("button", { name: "Workspace settings" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("tab", { name: "Columns" }));
  return screen.findByRole("dialog", { name: "Columns for new boards" });
}

function sentColumns(api: FakeApi): unknown[] {
  return api.requests
    .filter(({ method }) => method === "PATCH")
    .map(({ body }) => (body as { newBoardColumns: unknown }).newBoardColumns);
}

function shownNames(window: HTMLElement): string[] {
  const list = within(window).getByRole("list", { name: "Columns for new boards" });
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".truncate")?.textContent ?? "");
}

describe("NewBoardColumnsPanel", () => {
  it("lets owners add, move, recategorize and remove columns, saving each change", async () => {
    const { api } = apiFor("owner");
    renderApp("/workspaces/workspace", api);
    const window = await openColumns();

    const field = await within(window).findByRole("textbox", { name: "New column" });
    fireEvent.change(field, { target: { value: "Review" } });
    fireEvent.submit(field);
    await waitFor(() =>
      expect(shownNames(window)).toEqual(["To do", "In progress", "Review", "Done"]),
    );

    fireEvent.click(within(window).getByRole("button", { name: "Move Review up" }));
    expect(shownNames(window)).toEqual(["To do", "Review", "In progress", "Done"]);

    fireEvent.click(within(window).getByRole("combobox", { name: "Category of Review" }));
    const option = await screen.findByRole("option", { name: "Not started" });
    fireEvent.pointerDown(option);
    fireEvent.click(option);

    fireEvent.click(within(window).getByRole("button", { name: "Remove To do" }));
    expect(shownNames(window)).toEqual(["Review", "In progress", "Done"]);

    await waitFor(() => expect(sentColumns(api)).toHaveLength(4));
    expect(sentColumns(api).at(-1)).toEqual([
      { name: "Review", category: "not_started" },
      { name: "In progress", category: "active" },
      { name: "Done", category: "done" },
    ]);

    fireEvent.click(within(window).getByRole("button", { name: "Use the default columns" }));
    expect(shownNames(window)).toEqual(["To do", "In progress", "Done"]);
    await waitFor(() => expect(sentColumns(api).at(-1)).toBeNull());
    expect(
      within(window)
        .getByRole("button", { name: "Use the default columns" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("goes back to the saved columns when a save fails", async () => {
    const error = vi.spyOn(toast, "error");
    onTestFinished(() => error.mockRestore());
    const { api } = apiFor("admin");
    api.on("PATCH /api/v1/workspaces/workspace", () =>
      problem({ status: 403, detail: "Your role does not allow you to change it." }),
    );
    renderApp("/workspaces/workspace", api);
    const window = await openColumns();

    await waitFor(() => expect(shownNames(window)).toEqual(["To do", "In progress", "Done"]));
    fireEvent.click(within(window).getByRole("button", { name: "Remove To do" }));
    expect(shownNames(window)).toEqual(["In progress", "Done"]);

    await waitFor(() => expect(shownNames(window)).toEqual(["To do", "In progress", "Done"]));
    expect(error).toHaveBeenCalledWith("Could not save the columns for new boards.", {
      description: "Your role does not allow you to change it.",
    });
  });

  it("applies columns written as JSON, once they are valid", async () => {
    const { api } = apiFor("admin");
    renderApp("/workspaces/workspace", api);
    const window = await openColumns();

    fireEvent.click(within(window).getByRole("button", { name: "As JSON" }));
    const text = await within(window).findByRole("textbox", {
      name: "Columns for new boards, as JSON",
    });
    fireEvent.change(text, { target: { value: '[{ "name": "Ideas" }]' } });
    fireEvent.click(within(window).getByRole("button", { name: "Apply" }));
    expect(
      within(window).getByText("Column 1: its category is one of not_started, active, done."),
    ).toBeDefined();
    expect(sentColumns(api)).toEqual([]);

    const preset = [
      { name: "Ideas", category: "not_started" },
      { name: "Shipped", category: "done" },
    ];
    fireEvent.change(text, { target: { value: JSON.stringify(preset) } });
    fireEvent.click(within(window).getByRole("button", { name: "Apply" }));

    expect(shownNames(window)).toEqual(["Ideas", "Shipped"]);
    await waitFor(() => expect(sentColumns(api)).toEqual([preset]));
    expect(JSON.parse((text as HTMLTextAreaElement).value)).toEqual(preset);
  });

  it("copies the columns of another of the viewer's workspaces", async () => {
    const { api, workspace } = apiFor("owner");
    const other = fixtureWorkspace({
      id: "other",
      name: "Beta",
      newBoardColumns: [
        { name: "Inbox", category: "not_started" },
        { name: "Done", category: "done" },
      ],
    });
    const same = fixtureWorkspace({ id: "same", name: "Gamma" });
    api.on("GET /api/v1/workspaces", () => json({ items: [workspace, other, same] }));
    renderApp("/workspaces/workspace", api);
    const window = await openColumns();

    fireEvent.click(await within(window).findByRole("button", { name: "Copy from a workspace" }));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "BetaInbox, Done",
      "GammaTo do, In progress, Done",
    ]);
    expect(items[1]?.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(items[0] as HTMLElement);

    expect(shownNames(window)).toEqual(["Inbox", "Done"]);
    await waitFor(() => expect(sentColumns(api)).toEqual([other.newBoardColumns]));
  });

  it("shows members the columns without changing them", async () => {
    const { api } = apiFor("member");
    renderApp("/workspaces/workspace", api);
    const window = await openColumns();

    expect(
      await within(window).findByText("Only owners and admins can change them."),
    ).toBeDefined();
    expect(within(window).queryByRole("textbox", { name: "New column" })).toBeNull();
    expect(
      within(window)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["To doNot started", "In progressIn progress", "DoneDone"]);

    fireEvent.click(within(window).getByRole("button", { name: "As JSON" }));
    const text = await within(window).findByRole("textbox", {
      name: "Columns for new boards, as JSON",
    });
    expect(text.hasAttribute("readonly")).toBe(true);
    expect(within(window).queryByRole("button", { name: "Apply" })).toBeNull();
    expect(within(window).getByRole("button", { name: "Copy the columns as JSON" })).toBeDefined();
  });
});
