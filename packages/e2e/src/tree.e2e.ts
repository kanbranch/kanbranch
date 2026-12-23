import type { Locator, Page } from "@playwright/test";
import { dragOver, middleOf, waitUntilStill } from "./drag";
import { cardIn, expect, test } from "./fixtures";

/** The handle a link leaves `card` from (`source`) or reaches it at (`target`). */
const handle = (card: Locator, type: "source" | "target") =>
  card.locator(`.react-flow__handle.${type}`);

/** Clicks the middle of a link's line, which selects it. */
async function clickLink(page: Page, link: Locator): Promise<void> {
  const point = await link.locator("path.react-flow__edge-path").evaluate((path) => {
    const line = path as SVGPathElement;
    const middle = line.getPointAtLength(line.getTotalLength() / 2);
    const matrix = line.getScreenCTM();
    if (matrix === null) {
      throw new Error("The link is not drawn.");
    }
    return {
      x: middle.x * matrix.a + middle.y * matrix.c + matrix.e,
      y: middle.x * matrix.b + middle.y * matrix.d + matrix.f,
    };
  });
  await page.mouse.click(point.x, point.y);
}

test.describe("tree", () => {
  test("adds a link by dragging between cards, and refuses one closing a loop", async ({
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
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(build);

    await dragOver(page, handle(design, "source"), handle(build, "target"));
    await page.mouse.up();

    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    await expect
      .poll(async () => (await api.board(board.id)).dependencies)
      .toEqual([{ prerequisiteId: board.card("Design").id, dependentId: board.card("Build").id }]);

    await waitUntilStill(build);
    await dragOver(page, handle(build, "source"), handle(design, "target"));
    await page.mouse.up();

    await expect(page.getByText(/^That would close a loop/).first()).toBeVisible();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    expect((await api.board(board.id)).dependencies).toHaveLength(1);
  });

  test("moves cards by dragging, and keeps them in place when links change", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
        { title: "Test", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    const spots = async () => (await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot);
    await page.goto(`/boards/${board.id}/tree`);
    const [design, build, tested] = ["Design", "Build", "Test"].map((title) =>
      cardIn(page, board.card(title)),
    ) as [Locator, Locator, Locator];
    await waitUntilStill(build);
    const start = await middleOf(tested);

    await page.mouse.move(start.x - 60, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 200, start.y + 130, { steps: 20 });
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Arrange cards automatically" })).toBeVisible();
    const placed = await spots();
    for (const spot of placed) {
      expect(spot).not.toBeNull();
      expect([(spot?.x ?? 1) % 20, (spot?.y ?? 1) % 20].map(Math.abs)).toEqual([0, 0]);
    }

    await waitUntilStill(build);
    const before = [await middleOf(design), await middleOf(build), await middleOf(tested)];
    await dragOver(page, handle(build, "source"), handle(tested, "target"));
    await page.mouse.up();
    await expect(page.locator(".react-flow__edge")).toHaveCount(2);
    await waitUntilStill(tested);
    expect([await middleOf(design), await middleOf(build), await middleOf(tested)]).toEqual(before);
    expect(await spots()).toEqual(placed);

    // The right button pans, from a card too.
    await page.mouse.move(before[0]?.x ?? 0, before[0]?.y ?? 0);
    await page.mouse.down({ button: "right" });
    await page.mouse.move((before[0]?.x ?? 0) + 80, (before[0]?.y ?? 0) + 40, { steps: 8 });
    await page.mouse.up({ button: "right" });
    await waitUntilStill(design);
    expect((await middleOf(design)).x).toBeGreaterThan((before[0]?.x ?? 0) + 40);
    expect(await spots()).toEqual(placed);

    await page.keyboard.press("Control+z");
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving #3 Test in the tree.")).toBeVisible();
    expect(await spots()).toEqual([null, null, null]);
    await page.keyboard.press("Control+y");
    await expect(page.getByText("Redid moving #3 Test in the tree.")).toBeVisible();
    expect(await spots()).toEqual(placed);

    await page.getByRole("button", { name: "Arrange cards automatically" }).click();
    await expect.poll(spots).toEqual([null, null, null]);
  });

  test("keeps cards where they are when the first link is added", async ({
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
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(build);
    const before = await middleOf(build);

    await dragOver(page, handle(design, "source"), handle(build, "target"));
    await page.mouse.up();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    await expect.poll(async () => (await api.board(board.id)).cards[0]?.treeSpot).not.toBeNull();
    await waitUntilStill(build);
    const after = await middleOf(build);
    // No further than the grid takes it.
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(10);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(10);
  });

  test("removes a link with its Remove button and with the Delete key", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
        { title: "Test", column: "To do" },
      ],
      links: [
        ["Design", "Build"],
        ["Design", "Test"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const links = page.locator(".react-flow__edge");
    await expect(links).toHaveCount(2);
    await waitUntilStill(links.first());

    await clickLink(page, links.first());
    await page.getByRole("button", { name: "Remove" }).click();
    await expect(links).toHaveCount(1);
    await waitUntilStill(links.first());

    await clickLink(page, links.first());
    await page.keyboard.press("Delete");
    await expect(links).toHaveCount(0);
    await expect.poll(async () => (await api.board(board.id)).dependencies).toEqual([]);
  });
});
