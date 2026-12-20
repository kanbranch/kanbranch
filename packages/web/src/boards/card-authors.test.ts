import type { Card } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { authorshipText } from "./card-authors";

const NOW = new Date("2026-12-06T12:00:00.000Z");

describe("authorshipText", () => {
  const board = {
    ...fixtureBoard(),
    contributors: [
      { id: "ada", name: "Ada", kind: "person" as const },
      { id: "planner", name: "Planner", kind: "agent" as const },
    ],
  };
  const [first] = board.cards;
  if (first === undefined) {
    throw new Error("The fixture board has no cards.");
  }
  const card: Card = {
    ...first,
    createdBy: "ada",
    updatedBy: "planner",
    createdAt: "2026-12-03T12:00:00.000Z",
    updatedAt: "2026-12-05T10:00:00.000Z",
  };

  it("names who added the card and who last changed it", () => {
    expect(authorshipText(board, card, NOW)).toBe(
      "Added by Ada 3 days ago. Last changed by Planner (agent) yesterday.",
    );
  });

  it("leaves out changes for a card nobody changed since it was added", () => {
    const added = { ...card, updatedBy: "ada", updatedAt: card.createdAt };
    expect(authorshipText(board, added, NOW)).toBe("Added by Ada 3 days ago.");
  });

  it("names nobody it doesn't know", () => {
    const unknown = { ...card, createdBy: null, updatedBy: "gone" };
    expect(authorshipText(board, unknown, NOW)).toBe("Added 3 days ago. Last changed yesterday.");
  });
});
