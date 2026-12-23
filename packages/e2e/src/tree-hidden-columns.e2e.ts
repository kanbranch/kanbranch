import type { Page } from "@playwright/test";
import { middleOf, waitUntilStill } from "./drag";
import { cardIn, expect, test } from "./fixtures";

/** Hides the column `name` in the tree from the bar's menu, which stays open, then closes it. */
async function hideColumn(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Hide columns in the tree" }).click();
  await page.getByRole("menuitemcheckbox", { name }).click();
  await expect(page.getByRole("button", { name: "1 column hidden in the tree" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

test.describe("hiding columns in the tree", () => {
  test("shows their cards faint, or leaves them out as the settings say", async ({
    page,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Ship", column: "Done" },
      ],
      links: [["Design", "Ship"]],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const ship = cardIn(page, board.card("Ship"));
    await expect(ship).toBeVisible();

    await hideColumn(page, "Done");
    await expect(ship).toHaveAttribute("data-search", "other");
    await expect(cardIn(page, board.card("Design"))).toHaveAttribute("data-search", "match");

    await page.getByRole("button", { name: "End to end" }).last().click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Appearance" }).click();
    await settings.getByLabel("Hidden columns in the tree").click();
    await page.getByRole("option", { name: "Not shown" }).click();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);

    await expect(ship).toHaveCount(0);
    await expect(cardIn(page, board.card("Design"))).not.toHaveAttribute("data-search");
  });

  test("moves a card dropped where a card it leaves out sits off its place", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
        { title: "Ship", column: "Done" },
      ],
    });
    const ship = { x: 400, y: 0 };
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: board.card("Design").id, spot: { x: 0, y: 0 } },
        { cardId: board.card("Build").id, spot: { x: 0, y: 200 } },
        { cardId: board.card("Ship").id, spot: ship },
      ],
    });
    const done = (await api.board(board.id)).columns.find(({ name }) => name === "Done");
    await api.call("PUT", `/api/v1/boards/${board.id}/preferences/tree-hidden-columns`, {
      value: JSON.stringify([done?.id]),
    });
    await api.call("PUT", "/api/v1/preferences/tree-hidden-cards", { value: "gone" });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(build);
    await expect(cardIn(page, board.card("Ship"))).toHaveCount(0);

    // Where Ship would show: right of Design, as far as the zoom makes 400 points.
    const designBox = await design.boundingBox();
    if (designBox === null) throw new Error("Design is not on the screen.");
    const zoom = designBox.width / 240;
    const start = await middleOf(build);
    const target = await middleOf(design);
    await page.mouse.move(start.x - 60, start.y);
    await page.mouse.down();
    await page.mouse.move(target.x - 60 + ship.x * zoom, target.y, { steps: 20 });
    await expect(page.locator(".react-flow__viewport-portal").getByText("Ship")).toBeVisible();
    await page.mouse.up();

    await expect
      .poll(async () => {
        const spot = (await api.board(board.id)).cards.find(
          ({ title }) => title === "Build",
        )?.treeSpot;
        return (
          spot !== null &&
          spot !== undefined &&
          spot.x !== 0 &&
          !(Math.abs(spot.x - ship.x) < 240 && Math.abs(spot.y - ship.y) < 76)
        );
      })
      .toBe(true);
    await expect(page.locator(".react-flow__viewport-portal").getByText("Ship")).toHaveCount(0);
  });
});
