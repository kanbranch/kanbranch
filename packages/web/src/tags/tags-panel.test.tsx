import type { Tag } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";

/** A fake API whose workspace, of which the viewer is only a member, has the tags `tags`. */
function apiFor(tags: Tag[]): FakeApi {
  const workspace = fixtureWorkspace({ role: "member" });
  return fakeApi()
    .on("GET /api/v1/workspaces", () => json({ items: [workspace] }))
    .on("GET /api/v1/workspaces/workspace", () => json(workspace))
    .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }))
    .on("GET /api/v1/workspaces/workspace/tags", () => json({ items: tags }));
}

async function openTags(): Promise<HTMLElement> {
  const bar = within(await screen.findByRole("navigation", { name: "Workspace" }));
  fireEvent.click(await bar.findByRole("button", { name: "Workspace settings" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("tab", { name: "Tags" }));
  return screen.findByRole("dialog", { name: "Tags" });
}

describe("TagsPanel", () => {
  it("lets members add, rename, recolor and delete the workspace's tags", async () => {
    const tags: Tag[] = [{ id: "bug", name: "bug", color: "red" }];
    const api = apiFor(tags)
      .on("POST /api/v1/workspaces/workspace/tags", () => {
        const tag: Tag = { id: "ui", name: "UI", color: "orange" };
        tags.push(tag);
        return json(tag, 201);
      })
      .on("PATCH /api/v1/tags/bug", (body) => json(Object.assign(tags[0] ?? {}, body)))
      .on("DELETE /api/v1/tags/bug", () => {
        tags.shift();
        return new Response(null, { status: 204 });
      });
    renderApp("/workspaces/workspace", api);
    const window = await openTags();

    const field = await within(window).findByRole("textbox", { name: "New tag" });
    fireEvent.change(field, { target: { value: "UI" } });
    fireEvent.submit(field);
    expect(await within(window).findByRole("button", { name: "Rename tag UI" })).toBeDefined();

    fireEvent.click(within(window).getByRole("button", { name: "Color of bug: Red" }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Purple" }));
    expect(
      await within(window).findByRole("button", { name: "Color of bug: Purple" }),
    ).toBeDefined();

    fireEvent.click(within(window).getByRole("button", { name: "Rename tag bug" }));
    const rename = within(window).getByRole("textbox", { name: "New name for tag bug" });
    fireEvent.change(rename, { target: { value: "Bug" } });
    fireEvent.submit(rename);
    expect(await within(window).findByRole("button", { name: "Rename tag Bug" })).toBeDefined();

    fireEvent.click(within(window).getByRole("button", { name: "Delete tag Bug" }));
    const question = await screen.findByRole("alertdialog", { name: "Delete Bug?" });
    fireEvent.click(within(question).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(within(window).queryByRole("button", { name: "Delete tag Bug" })).toBeNull(),
    );

    expect(api.requests.filter(({ method }) => method !== "GET")).toEqual([
      { method: "POST", path: "/api/v1/workspaces/workspace/tags", body: { name: "UI" } },
      { method: "PATCH", path: "/api/v1/tags/bug", body: { color: "purple" } },
      { method: "PATCH", path: "/api/v1/tags/bug", body: { name: "Bug" } },
      { method: "DELETE", path: "/api/v1/tags/bug", body: undefined },
    ]);
  });

  it("says when the workspace has no tags", async () => {
    renderApp("/workspaces/workspace", apiFor([]));
    const window = await openTags();

    expect(await within(window).findByText("No tags yet.")).toBeDefined();
  });
});
