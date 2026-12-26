import type { Locator, Page } from "@playwright/test";
import { middleOf, waitUntilStill } from "./drag";
import { type Api, cardIn, expect, test } from "./fixtures";

/**
 * Picks `choice` in the tree's Arrange menu, whose button says the tree is arranged as `current`,
 * and then as `arrangement`.
 */
async function arrange(
  page: Page,
  current: string,
  choice: string,
  arrangement: string,
): Promise<void> {
  await page.getByRole("button", { name: `Arrange cards: ${current}` }).click();
  await page
    .getByRole("group", { name: "Arrange by" })
    .getByRole("menuitemradio", { name: choice })
    .click();
  await expect(page.getByRole("button", { name: `Arrange cards: ${arrangement}` })).toBeVisible();
  // The menu stays open for another choice.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/** Drags `card` by its title, down and right, and lets go. */
async function dragDown(page: Page, card: Locator): Promise<void> {
  await waitUntilStill(card);
  const start = await middleOf(card);
  await page.mouse.move(start.x - 60, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 40, start.y + 160, { steps: 20 });
  await page.mouse.up();
}

/** The viewer's places of the board's cards in the tree, by the API. */
async function spotsOf(api: Api, boardId: string) {
  return (await api.board(boardId)).cards.map(({ treeSpot }) => treeSpot);
}

test.describe("tree arrangements", () => {
  test("puts cards in lanes, and goes back to the viewer's own when one moves", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "In progress" },
        { title: "Ship", column: "Done" },
      ],
      links: [
        ["Design", "Build"],
        ["Build", "Ship"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const [design, build, ship] = ["Design", "Build", "Ship"].map((title) =>
      cardIn(page, board.card(title)),
    ) as [Locator, Locator, Locator];
    await waitUntilStill(ship);

    await arrange(page, "Custom", "Columns", "Lanes by column");
    for (const name of ["To do", "In progress", "Done"]) {
      await expect(page.getByRole("region", { name: `Lane ${name}` })).toBeVisible();
    }
    await waitUntilStill(ship);
    const [top, middle, bottom] = [
      await middleOf(design),
      await middleOf(build),
      await middleOf(ship),
    ];
    expect(top.y).toBeLessThan(middle.y);
    expect(middle.y).toBeLessThan(bottom.y);
    expect(top.x).toBeLessThan(middle.x);

    // Nobody placed a card yet, so nothing is replaced and nothing asks.
    await dragDown(page, build);
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Lane To do" })).toHaveCount(0);
    await expect.poll(async () => (await spotsOf(api, board.id)).includes(null)).toBe(false);

    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving #2 Build in the tree.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Arrange cards: Lanes by column" }),
    ).toBeVisible();
    await expect.poll(() => spotsOf(api, board.id)).toEqual([null, null, null]);
  });

  test("asks before a card moved there replaces where the viewer put cards", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [{ cardId: board.card("Design").id, spot: { x: 0, y: 0 } }],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const build = cardIn(page, board.card("Build"));
    await arrange(page, "Custom", "Links", "By links");
    const before = await spotsOf(api, board.id);

    await dragDown(page, build);
    const question = page.getByRole("alertdialog", { name: "Arrange the tree yourself?" });
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Arrange cards: By links" })).toBeVisible();
    expect(await spotsOf(api, board.id)).toEqual(before);

    await dragDown(page, build);
    await question.getByRole("button", { name: "Arrange it myself" }).click();
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await expect.poll(async () => (await spotsOf(api, board.id)).includes(null)).toBe(false);
  });

  test("opens a tree the viewer placed fitted beside the sidebar", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
    });
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: board.card("Design").id, spot: { x: 0, y: 0 } },
        { cardId: board.card("Build").id, spot: { x: 600, y: 0 } },
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);

    const sidebar = await page.locator('[data-slot="sidebar"]').boundingBox();
    const card = await design.boundingBox();
    if (sidebar === null || card === null) throw new Error("The sidebar or the card is not shown.");
    expect(card.x).toBeGreaterThan(sidebar.x + sidebar.width);
  });

  test("orders the cards of each column of links", async ({ page, makeBoard }) => {
    const titles = ["Build", "Docs", "Tests"];
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        ...titles.map((title) => ({ title, column: "To do" })),
      ],
      links: titles.map((title) => ["Design", title] as const),
    });
    await page.goto(`/boards/${board.id}/tree`);
    const cards = titles.map((title) => cardIn(page, board.card(title)));
    /** The titles of the cards Design leads to, top to bottom. */
    const topToBottom = async () => {
      const heights = await Promise.all(cards.map(async (card) => (await middleOf(card)).y));
      return titles.toSorted(
        (one, other) => (heights[titles.indexOf(one)] ?? 0) - (heights[titles.indexOf(other)] ?? 0),
      );
    };
    await arrange(page, "Custom", "Links", "By links");

    await page.getByRole("button", { name: "Arrange cards: By links" }).click();
    await page.getByRole("menuitemradio", { name: "Creation date" }).click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Arrange cards: By links, creation date, descending" }),
    ).toBeVisible();
    await expect.poll(topToBottom).toEqual(["Tests", "Docs", "Build"]);

    await page.getByRole("button", { name: /^Arrange cards: / }).click();
    await page.getByRole("menuitemradio", { name: "Ascending" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(topToBottom).toEqual(["Build", "Docs", "Tests"]);
  });
});
