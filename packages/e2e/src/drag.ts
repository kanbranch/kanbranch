import { expect, type Locator, type Page } from "@playwright/test";

/** The middle of what `locator` finds, on the screen. */
export async function middleOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error(`${locator} is not on the screen.`);
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Drags `from` over `to` with the left button, in small steps, as a hand would, since drag and
 * drop libraries wait for the pointer to move some way before they start, and holds it there:
 * the test lets go with `page.mouse.up()`, after looking at the page mid-drag if it needs to.
 */
export async function dragOver(page: Page, from: Locator, to: Locator): Promise<void> {
  const start = await middleOf(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 });
  const end = await middleOf(to);
  await page.mouse.move(end.x, end.y, { steps: 20 });
}

/**
 * Waits until what `locator` finds stays in place, e.g. after the tree laid itself out again,
 * which moves its cards: a drag aimed at where they were would miss.
 */
export async function waitUntilStill(locator: Locator): Promise<void> {
  let last = "";
  await expect
    .poll(async () => {
      const box = JSON.stringify(await locator.boundingBox());
      const still = box === last;
      last = box;
      return still;
    })
    .toBe(true);
}

/**
 * Waits until the drag of `card` has ended, its drop animation included: until then, the page
 * also shows a stand-in for it where it was.
 */
export async function waitForDrop(card: Locator): Promise<void> {
  await expect(card).toHaveCount(1);
  await expect(card).not.toHaveAttribute("aria-grabbed", "true");
}
