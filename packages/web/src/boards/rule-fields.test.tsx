import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeApi, json, renderApp } from "@/testing";
import { fixtureBoard } from "./board-fixture";

/** Opens the window of the card `cardId` on the fixture board. */
async function openCard(cardId: string): Promise<void> {
  const board = fixtureBoard();
  const card = board.cards.find((candidate) => candidate.id === cardId);
  if (card === undefined) throw new Error(`No card ${cardId}.`);
  renderApp(
    "/boards/board",
    fakeApi().on("GET /api/v1/boards/board", () => json(board)),
  );
  fireEvent.click(await screen.findByRole("button", { name: `Edit "${card.title}"` }));
  await screen.findByRole("dialog");
}

function preview(): string | null {
  return within(screen.getByRole("dialog")).getByRole("status").textContent;
}

function saveButton(): HTMLButtonElement {
  const button = screen.getByRole("button", { name: "Save" });
  if (!(button instanceof HTMLButtonElement)) throw new Error("Save is not a button.");
  return button;
}

describe("RuleFields", () => {
  it("opens on the card's custom rule with what it waits on", async () => {
    await openCard("launch");

    expect(await screen.findByRole("radio", { name: "Custom rule" })).toHaveProperty(
      "ariaChecked",
      "true",
    );
    const rule = screen.getByRole("group", { name: "Rule" });
    expect(within(rule).getByRole("combobox", { name: "Group type" })).toHaveProperty(
      "value",
      "any",
    );
    expect(
      within(rule)
        .getAllByRole("combobox", { name: "Card" })
        .map((select) => (select as HTMLSelectElement).value),
    ).toEqual(["docs", "api"]);
    expect(preview()).toBe('With this rule, "Launch" waits on Write the docs or Build the API.');
  });

  it("updates the preview as the rule changes", async () => {
    await openCard("launch");

    fireEvent.change(await screen.findByRole("combobox", { name: "Group type" }), {
      target: { value: "all" },
    });

    expect(preview()).toBe('With this rule, "Launch" waits on Write the docs and Build the API.');
  });

  it("blocks saving while a group is empty, and lets go once it is removed", async () => {
    await openCard("launch");

    fireEvent.click(await screen.findByRole("button", { name: "Group" }));

    expect(screen.getByText("Add a card or a group, or remove this group.")).toBeDefined();
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Remove group" }));
    expect(saveButton().disabled).toBe(false);
  });

  it("keeps focus in the rule as conditions are removed", async () => {
    await openCard("launch");
    function removeFocused(): void {
      const button = document.activeElement;
      if (!(button instanceof HTMLButtonElement)) throw new Error("No button has focus.");
      fireEvent.click(button);
    }

    fireEvent.click(await screen.findByRole("button", { name: "Group" }));
    screen.getByRole("button", { name: 'Remove "Write the docs"' }).focus();

    removeFocused();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: 'Remove "Build the API"' }),
    );
    removeFocused();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove group" }));

    removeFocused();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Card" }));
  });

  it("starts a custom rule from the default for a card without one", async () => {
    await openCard("api");

    expect(await screen.findByRole("radio", { name: "Every prerequisite done" })).toHaveProperty(
      "ariaChecked",
      "true",
    );
    expect(screen.queryByRole("group", { name: "Rule" })).toBeNull();
    expect(preview()).toBe('With this rule, "Build the API" waits on Set up the repository.');

    fireEvent.click(screen.getByRole("radio", { name: "Custom rule" }));

    const rule = screen.getByRole("group", { name: "Rule" });
    expect(within(rule).getAllByRole("combobox", { name: "Card" })).toHaveLength(2);
  });

  it("explains that a card without prerequisites has nothing to edit", async () => {
    await openCard("repo");

    expect(await screen.findByText(/requires no other cards/)).toBeDefined();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });
});
