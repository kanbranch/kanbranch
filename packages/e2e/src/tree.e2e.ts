import type { Locator, Page } from "@playwright/test";
import { dragOver, waitUntilStill } from "./drag";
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
