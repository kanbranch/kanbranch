import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/** Presses Ctrl+Z away from any field, and waits until the page says what it undid. */
async function undo(page: Page, action: string): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Control+z");
  await expect(page.getByText(`Undid ${action}.`)).toBeVisible();
}

test.describe("undo", () => {
  test("takes back changes to columns and to levels of the board's own", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [{ title: "Plan", column: "To do" }] });
    const before = await api.board(board.id);
    const high = before.scales.priority.levels.find(({ name }) => name === "High")?.id;
    await api.call("PATCH", `/api/v1/cards/${board.card("Plan").id}`, { priorityId: high });
    await page.goto(`/boards/${board.id}`);

    await page.getByRole("button", { name: "Settings of column Done" }).click();
    await page.getByRole("button", { name: "Delete column" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete column" }).click();
    await expect(page.getByRole("region", { name: "Done" })).toHaveCount(0);

    await page.getByRole("button", { name: "Board settings" }).click();
    await page.getByRole("button", { name: "Use own levels for priority" }).click();
    await page.getByRole("button", { name: "Move High down" }).click();
    await expect(page.getByRole("button", { name: "Move High down" })).toBeDisabled();
    await page.getByRole("button", { name: "Delete level High" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("button", { name: "Delete level High" })).toHaveCount(0);
    await page.getByRole("button", { name: "Use workspace's levels for priority" }).click();
    const question = page.getByRole("alertdialog");
    await question.getByRole("button", { name: "Use workspace's levels" }).click();
    await expect(page.getByRole("button", { name: "Use own levels for priority" })).toBeVisible();

    await undo(page, "going back to the workspace's priority levels");
    await undo(page, "deleting the priority level High");
    const restored = await api.board(board.id);
    const own = restored.scales.priority.levels.find(({ name }) => name === "High")?.id;
    expect(restored.cards[0]?.priorityId).toBe(own);
    await undo(page, "moving the priority level High");
    await undo(page, "giving the board its own priority levels");
    await undo(page, "deleting the column Done");

    await expect(page.getByRole("region", { name: "Done" })).toBeVisible();
    const after = await api.board(board.id);
    expect(after.columns.map(({ id }) => id)).toEqual(before.columns.map(({ id }) => id));
    expect(after.scales).toEqual(before.scales);
    expect(after.cards[0]?.priorityId).toBe(high);
  });
});
