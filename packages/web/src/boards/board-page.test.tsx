import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";

describe("BoardPage", () => {
  it("shows the path to the board, which leads back to its workspace", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
      .on("GET /api/v1/workspaces/workspace", () => json(fixtureWorkspace()))
      .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoard()] }))
      .on("GET /api/v1/boards/board", () => json(fixtureBoard()));
    const router = renderApp("/boards/board", api);

    const title = await screen.findByRole("heading", { name: "Launch plan", level: 1 });
    const path = title.parentElement as HTMLElement;
    const workspace = await within(path).findByRole("link", { name: "Acme" });
    expect(path.textContent).toBe("Acme/Launch plan");

    fireEvent.click(workspace);
    expect(await screen.findByRole("heading", { name: "Boards", level: 1 })).toBeDefined();
    expect(router.state.location.pathname).toBe("/workspaces/workspace");
  });
});
