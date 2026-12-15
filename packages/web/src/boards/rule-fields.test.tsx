import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureBoard } from "./board-fixture";
import { CardDialog } from "./card-dialog";

function renderDialog(cardId: string): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CardDialog board={fixtureBoard()} cardId={cardId} onClose={() => {}} />
    </QueryClientProvider>,
  );
}

function preview(): string | null {
  return screen.getByRole("status").textContent;
}

function saveButton(): HTMLButtonElement {
  const button = screen.getByRole("button", { name: "Save" });
  if (!(button instanceof HTMLButtonElement)) throw new Error("Save is not a button.");
  return button;
}

describe("RuleFields", () => {
  it("opens on the card's custom rule with what it waits on", async () => {
    renderDialog("launch");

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
    renderDialog("launch");

    fireEvent.change(await screen.findByRole("combobox", { name: "Group type" }), {
      target: { value: "all" },
    });

    expect(preview()).toBe('With this rule, "Launch" waits on Write the docs and Build the API.');
  });

  it("blocks saving while a group is empty, and lets go once it is removed", async () => {
    renderDialog("launch");

    fireEvent.click(await screen.findByRole("button", { name: "Group" }));

    expect(screen.getByText("Add a card or a group, or remove this group.")).toBeDefined();
    expect(saveButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Remove group" }));
    expect(saveButton().disabled).toBe(false);
  });

  it("keeps focus in the rule as conditions are removed", async () => {
    renderDialog("launch");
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
    renderDialog("api");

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
    renderDialog("repo");

    expect(await screen.findByText(/requires no other cards/)).toBeDefined();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(saveButton().disabled).toBe(false);
  });
});
