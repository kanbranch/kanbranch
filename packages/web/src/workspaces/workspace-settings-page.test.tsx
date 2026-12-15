import type { Workspace } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

const SETTINGS = "/workspaces/workspace/settings";

function apiFor(workspace: Workspace): FakeApi {
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
}

describe("WorkspaceSettingsPage", () => {
  it("renames the workspace", async () => {
    const api = apiFor(fixtureWorkspace()).on("PATCH /api/v1/workspaces/workspace", (body) =>
      json(fixtureWorkspace(body as Partial<Workspace>)),
    );
    renderApp(SETTINGS, api);

    fireEvent.change(await screen.findByRole("textbox", { name: "Name" }), {
      target: { value: "Acme Labs" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const header = screen.getByRole("banner");
    await waitFor(() => expect(within(header).getByText("Acme Labs")).toBeDefined());
    expect(api.sent("PATCH")).toEqual([
      { method: "PATCH", path: "/api/v1/workspaces/workspace", body: { name: "Acme Labs" } },
    ]);
  });

  it("deletes the workspace after asking, then goes home to those left", async () => {
    const labs = fixtureWorkspace({ id: "labs", name: "Labs" });
    const workspaces = [fixtureWorkspace(), labs];
    const api = apiFor(fixtureWorkspace())
      .on("GET /api/v1/workspaces", () => json({ items: workspaces }))
      .on("GET /api/v1/workspaces/labs", () => json(labs))
      .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }))
      .on("DELETE /api/v1/workspaces/workspace", () => {
        workspaces.shift();
        return new Response(null, { status: 204 });
      });
    const router = renderApp(SETTINGS, api);

    fireEvent.click(await screen.findByRole("button", { name: "Delete workspace" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Acme?" });
    expect(api.sent("DELETE")).toEqual([]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete workspace" }));

    expect(await screen.findByText("No boards yet.")).toBeDefined();
    expect(router.state.location.pathname).toBe("/");
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Labs" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Acme" })).toBeNull();
    expect(api.sent("DELETE")).toEqual([
      { method: "DELETE", path: "/api/v1/workspaces/workspace", body: undefined },
    ]);
  });

  it("offers members neither renaming nor deleting", async () => {
    renderApp(SETTINGS, apiFor(fixtureWorkspace({ role: "member" })));

    expect(await screen.findByText(/Only owners and admins can rename/)).toBeDefined();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
  });

  it("lets admins rename but not delete", async () => {
    renderApp(SETTINGS, apiFor(fixtureWorkspace({ role: "admin" })));

    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveProperty("value", "Acme");
    expect(screen.queryByRole("button", { name: "Delete workspace" })).toBeNull();
  });
});
