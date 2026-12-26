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
  test("puts cards in lanes, and keeps them as groups of the viewer's own when one moves", async ({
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
        ["Design", "Ship"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const [design, build, ship] = ["Design", "Build", "Ship"].map((title) =>
      cardIn(page, board.card(title)),
    ) as [Locator, Locator, Locator];
    await waitUntilStill(ship);

    await arrange(page, "Custom", "Columns", "Lanes by column");
    for (const name of ["To do", "In progress", "Done"]) {
      await expect(page.getByRole("region", { name: `Group ${name}` })).toBeVisible();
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

    // Only the card and its links change: the rest stays exactly where it was.
    const others = async () => [
      await design.boundingBox(),
      await ship.boundingBox(),
      await page
        .getByRole("region", { name: /^Group / })
        .evaluateAll((groups) =>
          groups.map((group) => [group.textContent, JSON.stringify(group.getBoundingClientRect())]),
        ),
    ];
    const before = await others();
    const untouched = page.locator(
      `[data-id="${board.card("Design").id}->${board.card("Ship").id}"] path`,
    );
    const pathBefore = await untouched.first().getAttribute("d");
    await dragDown(page, build);
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    for (const name of ["To do", "In progress", "Done"]) {
      await expect(page.getByRole("region", { name: `Group ${name}` })).toBeVisible();
    }
    await expect.poll(async () => (await spotsOf(api, board.id)).includes(null)).toBe(false);
    expect(await others()).toEqual(before);
    expect(await untouched.first().getAttribute("d")).toBe(pathBefore);

    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving #2 Build in the tree.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Arrange cards: Lanes by column" }),
    ).toBeVisible();
    await expect.poll(() => spotsOf(api, board.id)).toEqual([null, null, null]);

    // Lanes are edited as groups are. Their dot is by their name.
    const toDo = page.getByRole("region", { name: "Group To do" });
    await toDo.getByRole("button", { name: "To do", exact: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Color" }).hover();
    await page.getByRole("menuitemradio", { name: "Purple" }).click();
    await expect(toDo.locator(".bg-level-purple")).toBeVisible();
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await page.keyboard.press("Control+z");
    await expect(toDo.locator(".bg-level-purple")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Arrange cards: Lanes by column" }),
    ).toBeVisible();

    await page
      .getByRole("region", { name: "Group To do" })
      .getByRole("button", { name: "To do", exact: true })
      .dblclick();
    await page.getByRole("textbox", { name: "Group name" }).fill("Later");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Group Later" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Group Done" })).toBeVisible();
    expect(await design.boundingBox()).toEqual(before[0]);
  });

  test("saves an automatic arrangement as it shows", async ({ page, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "Done" },
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    await arrange(page, "Custom", "Columns", "Lanes by column");
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const before = await design.boundingBox();

    await page.getByRole("button", { name: "Arrange cards: Lanes by column" }).click();
    await page.getByRole("menuitem", { name: "Save as..." }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Release");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: "Arrange cards: Release", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Group Done" })).toBeVisible();
    await waitUntilStill(design);
    expect(await design.boundingBox()).toEqual(before);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Arrange cards: Release" }).click();
    await page.getByRole("menuitemradio", { name: "Release" }).hover();
    await expect(page.getByRole("menuitem", { name: "Rename arrangement Release" })).toHaveCSS(
      "opacity",
      "1",
    );
    await page.getByRole("menuitem", { name: "Rename arrangement Release" }).click();
    const field = page.getByRole("textbox", { name: "Arrangement name" });
    await page.getByRole("menuitem", { name: "Save as..." }).hover();
    await expect(field).toBeFocused();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Next one");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("menuitemradio", { name: "Next one" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await page.keyboard.press("Control+z");
    await expect(
      page.getByRole("button", { name: "Arrange cards: Lanes by column" }),
    ).toBeVisible();
  });

  test("groups cards, which move with their group, and saves and opens arrangements", async ({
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
    const [design, build] = [board.card("Design"), board.card("Build")];
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: design.id, spot: { x: 0, y: 0 } },
        { cardId: build.id, spot: { x: 500, y: 0 } },
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const card = cardIn(page, design);
    await waitUntilStill(card);
    const menu = page.getByRole("button", { name: /^Arrange cards: / });

    await card.click({ position: { x: 60, y: 14 }, button: "right" });
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(1);
    await page.getByRole("menuitem", { name: "New group with this card..." }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Backend");
    await page.keyboard.press("Enter");
    const group = page.getByRole("region", { name: "Group Backend" });
    await expect(group).toBeVisible();

    await menu.click();
    await page.getByRole("menuitem", { name: "Save as..." }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Release");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Arrange cards: Release" })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const spots = async () =>
      new Map((await api.board(board.id)).cards.map(({ id, treeSpot }) => [id, treeSpot]));
    const name = group.getByRole("button", { name: "Backend", exact: true });
    const start = await middleOf(name);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 160, { steps: 20 });
    await page.mouse.up();
    await expect(
      page.getByRole("button", { name: "Arrange cards: Release (changed)" }),
    ).toBeVisible();
    await expect.poll(async () => (await spots()).get(design.id)).toEqual({ x: 40, y: 160 });
    expect((await spots()).get(build.id)).toEqual({ x: 500, y: 0 });
    await expect.poll(async () => (await middleOf(name)).y - start.y).toBeCloseTo(160, 0);

    const before = await group.boundingBox();
    const corner = await middleOf(page.getByRole("button", { name: "Resize group Backend" }));
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 60, corner.y + 40, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => (await group.boundingBox())?.width)
      .toBeCloseTo((before?.width ?? 0) + 60, 0);

    // The size, the move, then the group itself come back, and go again.
    await expect(page.locator(".moving-group")).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid resizing the group Backend.")).toBeVisible();
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving the group Backend in the tree.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Arrange cards: Release", exact: true }),
    ).toBeVisible();
    expect((await spots()).get(design.id)).toEqual({ x: 0, y: 0 });

    // In lanes, then back to the saved one by its name, which nothing is lost for.
    await arrange(page, "Release", "Columns", "Lanes by column");
    await expect(group).toHaveCount(0);
    await menu.click();
    await page.getByRole("menuitemradio", { name: "Release" }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Arrange cards: Release" })).toBeVisible();
    await expect(group).toBeVisible();
    await page.reload();
    await expect(group).toBeVisible();

    await group.getByRole("button", { name: "Backend", exact: true }).dblclick();
    await page.getByRole("textbox", { name: "Group name" }).fill("Server");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Group Server" })).toBeVisible();

    await menu.click();
    await page.getByRole("menuitemradio", { name: "Release (changed)" }).hover();
    await page.getByRole("menuitem", { name: "Delete arrangement Release" }).click();
    const question = page.getByRole("alertdialog", { name: "Delete Release?" });
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Group Server" })).toBeVisible();
  });

  test("makes an automatic arrangement the viewer's own without asking, and undoes it", async ({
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
    // The place of Design isn't saved under a name, so leaving it asks.
    await page.getByRole("button", { name: "Arrange cards: Custom" }).click();
    await page
      .getByRole("group", { name: "Arrange by" })
      .getByRole("menuitemradio", { name: "Links" })
      .click();
    await page
      .getByRole("alertdialog", { name: "Arrange by links?" })
      .getByRole("button", { name: "Arrange" })
      .click();
    await expect(page.getByRole("button", { name: "Arrange cards: By links" })).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    const before = await spotsOf(api, board.id);

    await dragDown(page, build);
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect.poll(async () => (await spotsOf(api, board.id)).includes(null)).toBe(false);

    await page.keyboard.press("Control+z");
    await expect(page.getByRole("button", { name: "Arrange cards: By links" })).toBeVisible();
    await expect.poll(() => spotsOf(api, board.id)).toEqual(before);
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
