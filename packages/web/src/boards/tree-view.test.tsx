import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { CardActionsProvider } from "./card-actions";
import { TreeView } from "./tree-view";

// React Flow measures with browser APIs jsdom lacks.
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      readonly m22: number;
      constructor(transform: string) {
        const scale = /scale\(([\d.]+)\)/.exec(transform)?.[1];
        this.m22 = scale === undefined ? 1 : Number(scale);
      }
    },
  );
});

function renderTree(): HTMLElement {
  const { container } = render(
    <QueryClientProvider client={new QueryClient()}>
      <CardActionsProvider actions={{ editCard: () => {}, editRule: () => {} }}>
        <TreeView board={fixtureBoard()} />
      </CardActionsProvider>
    </QueryClientProvider>,
  );
  return container;
}

describe("TreeView", () => {
  it("shows every card once the layout is ready, locked ones marked", async () => {
    renderTree();

    expect(await screen.findByText("Write the spec")).toBeDefined();
    for (const title of ["Build the API", "Set up the repository", "Write the docs", "Launch"]) {
      expect(screen.getByText(title)).toBeDefined();
    }
    expect(screen.getAllByText("Locked")).toHaveLength(2);
  });

  it("explains how to edit links", async () => {
    renderTree();

    expect((await screen.findByRole("status")).textContent).toMatch(/^Drag from a card's right/);
  });
});
