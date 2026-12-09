import type { BoardDetail, Card } from "@kanbranch/api-client";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type FakeApi, fakeApi, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";

function cardOf(board: BoardDetail, cardId: string): Card {
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  return card;
}

/** A fake API serving the fixture board, which its card writes change. */
function apiFor(board: BoardDetail): FakeApi {
  let created = 0;
  return fakeApi()
    .on("GET /api/v1/boards/board", () => json(board))
    .on("POST /api/v1/boards/board/cards", (body) => {
      const { columnId, title } = body as Pick<Card, "columnId" | "title">;
      created += 1;
      const card: Card = { ...cardOf(board, "repo"), id: `new-${created}`, columnId, title };
      board.cards.push(card);
      return json(card, 201);
    })
    .on("PATCH /api/v1/cards/docs", (body) =>
      json(Object.assign(cardOf(board, "docs"), body as Partial<Card>)),
    )
    .on("DELETE /api/v1/cards/docs", () => {
      board.cards = board.cards.filter((card) => card.id !== "docs");
      board.dependencies = board.dependencies.filter(
        (edge) => edge.prerequisiteId !== "docs" && edge.dependentId !== "docs",
      );
      return new Response(null, { status: 204 });
    });
}

function titlesIn(laneName: string): (string | null | undefined)[] {
  return within(screen.getByRole("region", { name: laneName }))
    .queryAllByRole("listitem")
    .map((item) => item.querySelector('[data-slot="card-title"]')?.textContent);
}

async function editCard(title: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Edit "${title}"` }));
  return screen.findByRole("dialog", { name: "Edit card" });
}

describe("adding cards", () => {
  it("adds cards one after another, then closes on Escape", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const lane = await screen.findByRole("region", { name: "In progress" });
    fireEvent.click(within(lane).getByRole("button", { name: "Add card" }));
    const field = within(lane).getByRole("textbox", { name: "New card in In progress" });
    expect(document.activeElement).toBe(field);

    fireEvent.change(field, { target: { value: "Review the API " } });
    fireEvent.submit(field);
    await waitFor(() => expect(field).toHaveProperty("value", ""));
    fireEvent.change(field, { target: { value: "Load test" } });
    fireEvent.submit(field);
    await waitFor(() => expect(titlesIn("In progress")).toHaveLength(3));
    fireEvent.keyDown(field, { key: "Escape" });

    expect(titlesIn("In progress")).toEqual(["Build the API", "Review the API", "Load test"]);
    expect(api.sent("POST").map(({ body }) => body)).toEqual([
      { columnId: "doing", title: "Review the API" },
      { columnId: "doing", title: "Load test" },
    ]);
    expect(document.activeElement).toBe(within(lane).getByRole("button", { name: "Add card" }));
  });
});

describe("CardSheet", () => {
  it("edits a card's title and description, sending only what changed", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await editCard("Write the docs");
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Title" }), {
      target: { value: "Write the guide" },
    });
    fireEvent.change(within(sheet).getByRole("textbox", { name: "Description" }), {
      target: { value: "Install, then first board." },
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(titlesIn("To do")).toContain("Write the guide");
    expect(screen.getByText("Install, then first board.")).toBeDefined();
    expect(api.sent("PATCH")).toEqual([
      {
        method: "PATCH",
        path: "/api/v1/cards/docs",
        body: { title: "Write the guide", description: "Install, then first board." },
      },
    ]);
  });

  it("deletes a card after saying who stops waiting on it", async () => {
    const api = apiFor(fixtureBoard());
    renderApp("/boards/board", api);

    const sheet = await editCard("Write the docs");
    expect(
      within(sheet).getByText("1 card requires it and will stop waiting on it."),
    ).toBeDefined();
    fireEvent.click(within(sheet).getByRole("button", { name: "Delete card" }));
    const dialog = await screen.findByRole("alertdialog", { name: 'Delete "Write the docs"?' });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete card" }));

    await waitFor(() => expect(titlesIn("To do")).toEqual(["Set up the repository", "Launch"]));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.sent("DELETE")).toEqual([
      { method: "DELETE", path: "/api/v1/cards/docs", body: undefined },
    ]);
  });
});
