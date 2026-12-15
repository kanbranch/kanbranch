import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "@/boards/board-fixture";
import { fakeApi, fixtureWorkspace, json, problem, renderApp } from "@/testing";

describe("HomePage", () => {
  it("shows every workspace with its boards", async () => {
    const labs = fixtureWorkspace({ id: "labs", name: "Labs" });
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace(), labs] }))
      .on("GET /api/v1/workspaces/workspace/boards", () => json({ items: [fixtureBoard()] }))
      .on("GET /api/v1/workspaces/labs/boards", () => json({ items: [] }));
    renderApp("/", api);

    const page = within(await screen.findByRole("main"));
    expect(await page.findByText("No boards yet.")).toBeDefined();
    const links = page
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["New workspace", "/workspaces/new"],
      ["AAcme", "/workspaces/workspace"],
      ["Launch plan", "/boards/board"],
      ["LLabs", "/workspaces/labs"],
    ]);
  });

  it("invites a new account to start with a workspace", async () => {
    renderApp("/", fakeApi());

    expect(await screen.findByText(/Start with one/)).toBeDefined();
  });

  it("says why the workspaces could not load", async () => {
    const api = fakeApi().on("GET /api/v1/workspaces", () =>
      problem({ status: 500, detail: "The database is away." }),
    );
    renderApp("/", api);

    expect((await screen.findByRole("alert")).textContent).toContain("The database is away.");
  });
});
