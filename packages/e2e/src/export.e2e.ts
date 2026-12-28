import { readFile } from "node:fs/promises";
import type { WorkspaceExport } from "@kanbranch/api-client";
import { confirmEmail, expect, test } from "./fixtures";

test("downloads a workspace from its settings, and makes another from the file", async ({
  page,
  api,
  makeBoard,
}) => {
  const board = await makeBoard({
    cards: [
      { title: "Plan", column: "To do" },
      { title: "Build", column: "To do" },
    ],
    links: [["Plan", "Build"]],
  });
  const { workspaceId } = await api.board(board.id);
  await confirmEmail(page);
  await page.goto(`/workspaces/${workspaceId}`);
  await page.getByRole("button", { name: "Workspace settings" }).click();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export workspace" }).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toMatch(/-\d{4}-\d{2}-\d{2}\.json$/);
  const file: WorkspaceExport = JSON.parse(await readFile(await download.path(), "utf8"));
  const cards = file.boards.flatMap(({ columns }) => columns.flatMap(({ cards }) => cards));
  expect(cards.map(({ title, prerequisites }) => [title, prerequisites])).toEqual([
    ["Build", [1]],
    ["Plan", []],
  ]);

  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "New workspace" }).click();
  await page.getByLabel("Exported workspace").setInputFiles(await download.path());
  await expect(page).not.toHaveURL(new RegExp(workspaceId));
  await page.getByRole("main").getByRole("link", { name: "Board" }).click();
  await expect(page.getByText("Plan", { exact: true })).toBeVisible();

  const importedId = (await api.board(page.url().split("/").at(-1) ?? "")).workspaceId;
  expect(importedId).not.toBe(workspaceId);
  // Away from its board first, which would fail to load once it is gone.
  await page.goto("/");
  await api.call("DELETE", `/api/v1/workspaces/${importedId}`);
});
