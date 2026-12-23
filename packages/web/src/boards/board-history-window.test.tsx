import type { Contributor, HistoryEntry } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { HISTORY_PAGE_SIZE } from "@/api/queries";
import { type FakeApi, fakeApi, fixtureWorkspace, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";

const ADA: Contributor = { id: "ada", name: "Ada", kind: "person" };

function entry(id: string, change: HistoryEntry["change"], actor = ADA): HistoryEntry {
  return { id, at: new Date().toISOString(), actor, change, restorable: false };
}

function apiWithHistory(...pages: HistoryEntry[][]): FakeApi {
  let page = 0;
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(fixtureBoard()))
    .on("GET /api/v1/workspaces", () => json({ items: [fixtureWorkspace()] }))
    .on("GET /api/v1/boards/board/history", () => json({ items: pages[page++] ?? [] }));
}

async function openHistory(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Board history" }));
  return screen.findByRole("dialog", { name: "Board history" });
}

describe("BoardHistoryWindow", () => {
  it("lists who changed what, newest first, and opens the cards still on the board", async () => {
    const api = apiWithHistory([
      entry("2", {
        kind: "cardEdited",
        card: { id: "spec", number: 1, title: "Write the spec" },
        edits: { title: { from: "Spec", to: "Write the spec" } },
      }),
      entry(
        "1",
        { kind: "cardDeleted", card: { id: "gone", number: 9, title: "Old idea" } },
        {
          id: "bot",
          name: "Planner",
          kind: "agent",
        },
      ),
    ]);
    renderApp("/boards/board", api);

    const window = within(await openHistory());
    const rows = await window.findAllByRole("listitem");
    expect(rows[0]?.textContent).toContain("Ada edited #1 Write the spec");
    expect(rows[0]?.textContent).toContain("Title: Spec → Write the spec");
    expect(window.getByText(/Planner \(agent\)/).closest("li")?.textContent).toContain(
      "deleted #9 Old idea",
    );
    expect(window.queryByRole("button", { name: "#9 Old idea" })).toBeNull();

    fireEvent.click(window.getByRole("button", { name: "#1 Write the spec" }));
    expect(await screen.findByRole("dialog", { name: /Write the spec/ })).toBeDefined();
  });

  it("shows the card it opens on the board too, outlined until its window closes", async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");
    onTestFinished(() => scrollIntoView.mockRestore());
    renderApp(
      "/boards/board",
      apiWithHistory([
        entry("1", {
          kind: "cardAdded",
          card: { id: "spec", number: 1, title: "Write the spec" },
          column: "Done",
        }),
      ]),
    );
    const window = within(await openHistory());

    fireEvent.click(await window.findByRole("button", { name: "#1 Write the spec" }));
    const dialog = await screen.findByRole("dialog", { name: /Write the spec/ });
    const card = document.querySelector('[data-board-view] [data-card-id="spec"]');
    await waitFor(() => expect(card?.getAttribute("data-shown")).toBe("held"));
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(card);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Fading, as cards shown elsewhere do.
    expect(card?.getAttribute("data-shown")).toBe("");
  });

  it("restores deleted cards the board still keeps", async () => {
    const old = { id: "gone", number: 9, title: "Old idea" };
    const deleted = entry("2", { kind: "cardDeleted", card: old });
    const expired = entry("1", {
      kind: "cardDeleted",
      card: { id: "older", number: 8, title: "Older idea" },
    });
    const restored = entry("3", { kind: "cardRestored", card: old, column: "To do" });
    const api = apiWithHistory(
      [{ ...deleted, restorable: true }, expired],
      [restored, deleted, expired],
    ).on("POST /api/v1/cards/gone/restore", () =>
      json({ ...fixtureBoard().cards[0], ...old }, 201),
    );
    renderApp("/boards/board", api);
    const window = within(await openHistory());

    fireEvent.click(await window.findByRole("button", { name: "Restore #9 Old idea" }));

    expect(await window.findByText(/restored/)).toBeDefined();
    expect(window.queryByRole("button", { name: /^Restore/ })).toBeNull();
    expect(api.sent("POST").map(({ path }) => path)).toEqual(["/api/v1/cards/gone/restore"]);
  });

  it("says when there is nothing yet", async () => {
    renderApp("/boards/board", apiWithHistory([]));

    expect(await within(await openHistory()).findByText("No changes recorded yet.")).toBeDefined();
  });

  it("shows older changes a page at a time", async () => {
    const first = Array.from({ length: HISTORY_PAGE_SIZE }, (_, index) =>
      entry(`n${index}`, { kind: "columnAdded", column: `Column ${index}`, category: "active" }),
    );
    const older = [entry("old", { kind: "columnDeleted", column: "Ancient" })];
    const api = apiWithHistory(first, older);
    renderApp("/boards/board", api);

    const window = within(await openHistory());
    fireEvent.click(await window.findByRole("button", { name: "Show older changes" }));

    expect(await window.findByText("Ancient")).toBeDefined();
    await waitFor(() =>
      expect(window.queryByRole("button", { name: "Show older changes" })).toBeNull(),
    );
    expect(api.sent("GET").map(({ path }) => path)).toContain(
      `/api/v1/boards/board/history?limit=${HISTORY_PAGE_SIZE}&before=n${HISTORY_PAGE_SIZE - 1}`,
    );
  });
});
