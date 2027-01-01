import { cardIn, columnOf, expect, test } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.describe("phone", () => {
  test("shows a column at a time, and moves a card from its window", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [{ title: "Pack", column: "To do" }] });
    await page.goto(`/boards/${board.id}`);
    const lanes = page.locator('[data-slot="lane"]');
    await expect(cardIn(page, board.card("Pack"))).toBeVisible();
    const footBar = page.locator('[data-slot="foot-bar"]');

    const lane = await lanes.first().boundingBox();
    const bar = await footBar.boundingBox();
    if (lane === null || bar === null) {
      throw new Error("The board or the bar is not on the screen.");
    }
    expect(lane.width).toBeGreaterThan(350);
    expect(lane.x + lane.width).toBeLessThanOrEqual(390);
    expect(lane.y + lane.height).toBeLessThanOrEqual(bar.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await page.getByRole("button", { name: 'Edit "Pack"', exact: true }).tap();
    const cardWindow = page.locator('[data-slot="floating-window"]');
    const box = await cardWindow.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar.y);
    await cardWindow.getByRole("combobox", { name: "Column" }).tap();
    await page.getByRole("option", { name: "Done" }).tap();
    await cardWindow.getByRole("button", { name: "Save" }).tap();
    await expect(cardWindow).toHaveCount(0);
    await expect.poll(async () => columnOf(await api.board(board.id), "Pack")).toBe("Done");
  });

  test("opens cards maximized above the bar at the foot, and restores their size", async ({
    page,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [{ title: "Pack", column: "To do" }] });
    await page.goto(`/boards/${board.id}`);
    await page.getByRole("button", { name: 'Edit "Pack"', exact: true }).tap();
    const cardWindow = page.locator('[data-slot="floating-window"]');
    const bar = await page.locator('[data-slot="foot-bar"]').boundingBox();

    const maximized = await cardWindow.boundingBox();
    if (maximized === null || bar === null) {
      throw new Error("The window or the bar is not on the screen.");
    }
    expect(maximized).toMatchObject({ x: 5, y: 5, width: 380 });
    expect(maximized.y + maximized.height).toBe(bar.y - 5);

    await cardWindow.getByRole("button", { name: "Restore size" }).tap();
    const restored = await cardWindow.boundingBox();
    expect(restored?.width).toBe(358);
    expect(restored?.y).toBeGreaterThan(maximized.y);
  });

  test("goes around from the bar at the foot", async ({ page, makeBoard }) => {
    const board = await makeBoard({ cards: [] });
    await page.goto("/");

    await page.getByRole("button", { name: "Workspaces", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Board", exact: true }).tap();
    await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));

    await page.getByRole("button", { name: "Account", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Settings" }).tap();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await page.getByRole("link", { name: "Home" }).tap();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  });

  test("shows that a window's tabs go on past its edge, and scrolls to them", async ({
    page,
    makeBoard,
  }) => {
    await makeBoard({ cards: [] });
    await page.goto("/");
    await page.getByRole("button", { name: "Account", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Settings" }).tap();
    const settings = page.getByRole("dialog", { name: "Settings" });
    const tabs = settings.getByRole("tablist", { name: "Settings" });
    const last = tabs.getByRole("tab").last();
    const earlier = settings.getByRole("button", { name: "Earlier tabs" });
    const more = settings.getByRole("button", { name: "More tabs" });

    const windowBox = await settings.boundingBox();
    expect((windowBox?.x ?? 0) + (windowBox?.width ?? 0)).toBeLessThanOrEqual(390);
    await expect(more).toBeVisible();
    await expect(earlier).toHaveCount(0);

    await more.tap();
    await expect(earlier).toBeVisible();
    await expect(more).toHaveCount(0);
    await last.tap();
    await expect(last).toHaveAttribute("aria-selected", "true");
    const list = await tabs.boundingBox();
    const tab = await last.boundingBox();
    if (list === null || tab === null) {
      throw new Error("The tabs are not on the screen.");
    }
    expect(tab.x).toBeGreaterThanOrEqual(list.x);
    // Scrolling stops at a whole pixel, short of a tab ending inside one.
    expect(tab.x + tab.width).toBeLessThanOrEqual(list.x + list.width + 1);

    await earlier.tap();
    await expect(more).toBeVisible();
    await expect(earlier).toHaveCount(0);
  });
});
