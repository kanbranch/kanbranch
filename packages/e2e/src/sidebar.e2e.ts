import { expect, test } from "./fixtures";

// Scrollbars take room from the page, as in a desktop browser. Playwright hides them.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

test.describe("sidebar", () => {
  test("hides a workspace's boards from a button on its row, also after a reload", async ({
    page,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [] });
    await page.goto(`/boards/${board.id}`);
    const sidebar = page.locator('[data-slot="sidebar"]');
    const boardLink = sidebar.locator(`a[href="/boards/${board.id}"]`);
    const hide = sidebar.getByRole("button", { name: /^Hide the boards of / });
    await expect(boardLink).toBeVisible();
    await expect(hide).toHaveCSS("opacity", "0");

    await sidebar.locator('a[href^="/workspaces/"]').hover();
    await expect(hide).toHaveCSS("opacity", "1");
    const saved = page.waitForResponse((response) => response.request().method() === "PUT");
    await hide.click();
    await expect(boardLink).toHaveCount(0);
    await saved;

    await page.reload();
    const show = sidebar.getByRole("button", { name: /^Show the boards of / });
    await expect(show).toHaveCSS("opacity", "1");
    await expect(boardLink).toHaveCount(0);
    await show.click();
    await expect(boardLink).toBeVisible();
  });

  test("slides a workspace's boards closed and open", async ({ page, makeBoard }) => {
    const board = await makeBoard({ cards: [] });
    await page.goto(`/boards/${board.id}`);
    const sidebar = page.locator('[data-slot="sidebar"]');
    await expect(sidebar.locator(`a[href="/boards/${board.id}"]`)).toBeVisible();

    // The height of the workspace with its boards on each frame after a press on the button.
    const heightsAfterToggling = () =>
      sidebar.evaluate(async (element) => {
        const toggle = element.querySelector<HTMLElement>('[aria-label*="the boards of"]');
        const workspace = toggle?.closest('[data-slot="collapsible"]');
        if (!toggle || !workspace) {
          throw new Error("The sidebar shows no workspace with boards.");
        }
        const heights = [workspace.getBoundingClientRect().height];
        toggle.click();
        const start = performance.now();
        while (performance.now() - start < 300) {
          await new Promise(requestAnimationFrame);
          heights.push(workspace.getBoundingClientRect().height);
        }
        return heights;
      });

    const closing = await heightsAfterToggling();
    const opening = await heightsAfterToggling();
    expect(closing).toEqual(closing.toSorted((a, b) => b - a));
    expect(opening).toEqual(opening.toSorted((a, b) => a - b));
    expect(new Set(closing).size).toBeGreaterThan(2);
    expect(new Set(opening).size).toBeGreaterThan(2);
    expect(opening.at(-1)).toBe(closing[0]);
  });

  test("is as tall as a board's bar and columns together", async ({ page, makeBoard }) => {
    const titles = Array.from({ length: 30 }, (_, index) => `Card ${index + 1}`);
    const board = await makeBoard({
      cards: titles.map((title) => ({ title, column: "To do" })),
    });
    await page.goto(`/boards/${board.id}`);
    const lane = page.getByRole("region", { name: "To do" });
    await expect(lane).toBeVisible();

    // Wide enough for every column, and with more to scroll to, which shows a scrollbar.
    for (const width of [1600, 900]) {
      await page.setViewportSize({ width, height: 720 });
      const sidebar = await page.locator('[data-slot="sidebar"] > div').boundingBox();
      const bar = await page.locator('[data-slot="content-bar"] > header').boundingBox();
      const column = await lane.boundingBox();
      if (sidebar === null || bar === null || column === null) {
        throw new Error("The sidebar or the board is not on the screen.");
      }
      expect(sidebar.y).toBe(bar.y);
      expect(sidebar.y + sidebar.height).toBe(column.y + column.height);
    }
  });

  test("keeps its icons in place while it collapses", async ({ page, api }) => {
    await api.call("POST", "/api/v1/workspaces", { name: "End to end" });
    await page.goto("/");
    const sidebar = page.locator('[data-slot="sidebar"]');
    await expect(sidebar.getByRole("link", { name: "End to end" })).toBeVisible();

    // The home icon's left edge on each frame of the animation.
    const lefts = await sidebar.evaluate(async (element) => {
      const collapse = element.querySelector<HTMLElement>('[aria-label="Collapse sidebar"]');
      const panel = element.firstElementChild;
      if (collapse === null || panel === null) {
        throw new Error("The sidebar is not open.");
      }
      const homeIcon = () =>
        element.querySelector('a[href="/"] > svg')?.getBoundingClientRect().left ?? Number.NaN;
      const frames = [homeIcon()];
      collapse.click();
      do {
        await new Promise(requestAnimationFrame);
        frames.push(homeIcon());
      } while (panel.getAnimations().length > 0);
      return frames;
    });

    expect(lefts.length).toBeGreaterThan(3);
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(2);
  });
});
