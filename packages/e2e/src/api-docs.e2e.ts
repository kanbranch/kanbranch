import { expect, test } from "./fixtures";

test("the API reference shows the server's own document", async ({ page }) => {
  await page.goto("/api-docs");

  await expect(page.getByRole("heading", { name: "KanBranch API", level: 1 })).toBeVisible();
  await expect(page.getByText("Kanban boards whose cards unlock")).toBeVisible();
});

test("a problem's type leads to a page describing it", async ({ page }) => {
  await page.goto("/problems/dependency-cycle");

  await expect(page.getByRole("heading", { name: "Dependency cycle" })).toBeVisible();
});
