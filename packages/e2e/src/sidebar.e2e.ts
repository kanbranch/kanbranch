import { expect, test } from "./fixtures";

test.describe("sidebar", () => {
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
