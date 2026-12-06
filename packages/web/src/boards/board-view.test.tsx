import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { BoardView } from "./board-view";

function lane(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

function cardTitles(laneName: string): (string | null | undefined)[] {
  return within(lane(laneName))
    .queryAllByRole("listitem")
    .map((item) => item.querySelector('[data-slot="card-title"]')?.textContent);
}

describe("BoardView", () => {
  it("shows each column with its cards in order", () => {
    render(<BoardView board={fixtureBoard()} />);

    const columnNames = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(columnNames).toEqual(["To do", "In progress", "Done", "Archive"]);
    expect(cardTitles("To do")).toEqual(["Set up the repository", "Write the docs", "Launch"]);
    expect(cardTitles("In progress")).toEqual(["Build the API"]);
    expect(cardTitles("Archive")).toEqual([]);
  });

  it("marks locked cards and names what they wait on", () => {
    render(<BoardView board={fixtureBoard()} />);

    const launch = within(lane("To do")).getAllByRole("listitem")[2];
    if (launch === undefined) throw new Error("Expected a third card in To do.");
    expect(within(launch).getByText("Locked")).toBeDefined();
    expect(within(launch).getByText("Waiting on Write the docs, Build the API")).toBeDefined();

    const docs = within(lane("To do")).getAllByRole("listitem")[1];
    if (docs === undefined) throw new Error("Expected a second card in To do.");
    expect(within(docs).queryByText("Locked")).toBeNull();
    expect(within(docs).getByText("User guide.")).toBeDefined();
  });
});
