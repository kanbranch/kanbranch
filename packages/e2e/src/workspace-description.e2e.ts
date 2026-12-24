import { expect, test } from "./fixtures";

const LONG = `${"Our plans for the year. ".repeat(100)}\n\n[The last link](https://example.com)`;

test("cuts a long description off until asked for the rest, and shows a short one whole", async ({
  page,
  api,
  makeBoard,
}) => {
  const { workspaceId } = await api.board((await makeBoard({ cards: [] })).id);
  const path = `/api/v1/workspaces/${workspaceId}`;
  await api.call("PATCH", path, { description: LONG });
  await page.goto(`/workspaces/${workspaceId}`);
  const description = page.getByRole("region", { name: "Description" });
  const more = description.getByRole("button", { name: "Show more" });
  const less = description.getByRole("button", { name: "Show less" });
  const link = description.getByRole("link", { name: "The last link" });

  await expect(more).toBeVisible();
  await expect(link).not.toBeInViewport();
  await more.click();
  await expect(link).toBeInViewport();

  // Scrolled, the text doesn't show above the page's bar or beside it.
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.mouse.move(700, 200);
  await page.mouse.wheel(0, 150);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(150);
  const shows = await description.evaluate((element) =>
    [
      [700, 6],
      [346, 40],
    ].map(([x = 0, y = 0]) => element.contains(document.elementFromPoint(x, y))),
  );
  expect(shows).toEqual([false, false]);
  await page.setViewportSize({ width: 1280, height: 720 });

  await less.click();
  await expect(link).not.toBeInViewport();

  // Reaching a link that is cut off shows the rest.
  await link.focus();
  await expect(less).toBeVisible();
  await expect(link).toBeInViewport();

  await api.call("PATCH", path, { description: "Short." });
  await page.reload();
  await expect(description.getByText("Short.")).toBeVisible();
  await expect(more).toHaveCount(0);
});
