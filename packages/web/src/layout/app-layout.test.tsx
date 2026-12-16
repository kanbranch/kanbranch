import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import { fakeApi, fixtureWorkspace, json, renderApp, stubReactFlowApis } from "@/testing";

function frame(): Element | null {
  return document.querySelector("[data-slot=app-frame]");
}

describe("AppLayout", () => {
  it("draws the home page on the plain background", async () => {
    renderApp("/", fakeApi());
    await screen.findByText(/Start with one/);

    expect(frame()?.classList.contains("dot-grid")).toBe(false);
  });

  it("draws the kanban view on the plain background", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    renderApp("/boards/board", api);
    await screen.findByRole("heading", { name: "Launch plan", level: 1 });

    expect(frame()?.classList.contains("dot-grid")).toBe(false);
  });

  it("draws a workspace's page on the plain background", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [] }));
    renderApp("/workspaces/workspace", api);
    await screen.findByText("No boards yet.");

    expect(frame()?.classList.contains("dot-grid")).toBe(false);
  });

  it("draws the tree view on the grid of dots", async () => {
    stubReactFlowApis();
    const api = fakeApi()
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    renderApp("/boards/board/tree", api);
    await screen.findByRole("heading", { name: "Launch plan", level: 1 });

    expect(frame()?.classList.contains("dot-grid")).toBe(true);
  });
});
