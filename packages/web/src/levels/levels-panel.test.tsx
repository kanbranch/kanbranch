import type { Level, Scale, Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

function scale(kind: Scale["kind"], names: readonly string[]): Scale {
  return {
    id: `${kind}-scale`,
    kind,
    boardId: null,
    levels: names.map((name, index) => ({
      id: name.toLowerCase(),
      name,
      color: "gray",
      position: `a${index}`,
    })),
  };
}

const SCALES = [scale("priority", ["Low", "Medium", "High"]), scale("complexity", ["S", "L"])];

function apiFor(workspace: Workspace = fixtureWorkspace()): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/members", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/agents", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/scales", () => json({ items: SCALES }));
}

/** Opens the workspace's window on its levels. */
async function openLevels(): Promise<HTMLElement> {
  const bar = within(await screen.findByRole("navigation", { name: "Workspace" }));
  fireEvent.click(await bar.findByRole("button", { name: "Workspace settings" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("tab", { name: "Levels" }));
  return screen.findByRole("dialog", { name: "Levels" });
}

function levelNames(window: HTMLElement, scaleName: string): string[] {
  return within(within(window).getByRole("list", { name: scaleName }))
    .getAllByRole("listitem")
    .map((item) => item.textContent ?? "");
}

describe("LevelsPanel", () => {
  it("lists each scale's levels, lowest first, and adds one", async () => {
    const urgent: Level = { id: "urgent", name: "Urgent", color: "gray", position: "a3" };
    const api = apiFor().on("POST /api/v1/scales/priority-scale/levels", () => json(urgent, 201));
    renderApp("/workspaces/workspace", api);
    const window = await openLevels();

    await waitFor(() =>
      expect(within(window).getAllByRole("button", { name: /^Rename level/ })).toHaveLength(5),
    );
    expect(
      within(within(window).getByRole("list", { name: "Complexity" }))
        .getAllByRole("button", { name: /^Rename level/ })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["Rename level S", "Rename level L"]);

    const field = within(window).getByRole("textbox", { name: "New priority level" });
    fireEvent.change(field, { target: { value: "Urgent" } });
    fireEvent.submit(field);
    await waitFor(() =>
      expect(api.sent("POST")).toEqual([
        { method: "POST", path: "/api/v1/scales/priority-scale/levels", body: { name: "Urgent" } },
      ]),
    );
  });

  it("moves a level up or down, but not past either end", async () => {
    const api = apiFor().on("POST /api/v1/levels/medium/move", () =>
      json({ id: "medium", name: "Medium", position: "Zz" }),
    );
    renderApp("/workspaces/workspace", api);
    const window = await openLevels();

    const lowUp = await within(window).findByRole("button", { name: "Move Low up" });
    expect(lowUp.hasAttribute("disabled")).toBe(true);
    const highDown = within(window).getByRole("button", { name: "Move High down" });
    expect(highDown.hasAttribute("disabled")).toBe(true);

    fireEvent.click(within(window).getByRole("button", { name: "Move Medium up" }));
    await waitFor(() =>
      expect(api.sent("POST")).toEqual([
        { method: "POST", path: "/api/v1/levels/medium/move", body: { beforeId: "low" } },
      ]),
    );
  });

  it("changes a level's color from its menu", async () => {
    const api = apiFor().on("PATCH /api/v1/levels/low", () =>
      json({ id: "low", name: "Low", color: "blue", position: "a0" }),
    );
    renderApp("/workspaces/workspace", api);
    const window = await openLevels();

    fireEvent.click(await within(window).findByRole("button", { name: "Color of Low: Gray" }));
    const menu = await screen.findByRole("menu");
    expect(
      within(menu)
        .getAllByRole("menuitemradio")
        .map((item) => item.textContent),
    ).toEqual(["Gray", "Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink"]);
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Blue" }));

    await waitFor(() =>
      expect(api.sent("PATCH")).toEqual([
        { method: "PATCH", path: "/api/v1/levels/low", body: { color: "blue" } },
      ]),
    );
  });

  it("deletes a level, its cards moving to the one below unless told otherwise", async () => {
    const api = apiFor().on(
      "DELETE /api/v1/levels/high",
      () => new Response(null, { status: 204 }),
    );
    renderApp("/workspaces/workspace", api);
    const window = await openLevels();

    fireEvent.click(await within(window).findByRole("button", { name: "Delete level High" }));
    const question = await screen.findByRole("alertdialog", { name: "Delete High?" });
    const select = within(question).getByRole("combobox", { name: "Rate its cards" });
    expect(select.textContent).toContain("Medium");
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));

    await waitFor(() =>
      expect(api.sent("DELETE")).toEqual([
        { method: "DELETE", path: "/api/v1/levels/high?moveCardsTo=medium", body: undefined },
      ]),
    );
  });

  it("shows members the levels without ways to change them", async () => {
    renderApp("/workspaces/workspace", apiFor(fixtureWorkspace({ role: "member" })));
    const window = await openLevels();

    expect(
      await within(window).findByText("Only owners and admins can change the levels."),
    ).toBeDefined();
    expect(levelNames(window, "Priority")).toEqual(["Low", "Medium", "High"]);
    expect(within(window).queryByRole("button", { name: /level/ })).toBeNull();
    expect(within(window).queryByRole("textbox")).toBeNull();
  });
});
