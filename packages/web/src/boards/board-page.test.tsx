import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import { fixtureBoard, fixtureBoardSummary } from "./board-fixture";

describe("BoardPage", () => {
  it("shows the path to the board, which leads back to its workspace", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoardSummary()] }))
      .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    const router = renderApp("/boards/board", api);

    const title = await screen.findByRole("heading", { name: "Launch plan", level: 1 });
    const path = title.parentElement as HTMLElement;
    const workspace = await within(path).findByRole("link", { name: "Acme" });
    expect(path.textContent).toBe("Acme/Launch plan");
    const views = within(screen.getByRole("navigation", { name: "Board views" }));
    expect(views.getByRole("link", { name: "Kanban" }).getAttribute("aria-current")).toBe("page");
    expect(views.getByRole("link", { name: "Tree" }).getAttribute("aria-current")).toBeNull();

    fireEvent.click(workspace);
    expect(await screen.findByRole("heading", { name: "Boards", level: 2 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
  });
});
