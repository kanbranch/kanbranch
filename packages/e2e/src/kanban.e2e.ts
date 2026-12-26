import { dragOver, middleOf, waitForDrop } from "./drag";
import { cardIn, columnOf, expect, test } from "./fixtures";

const lane = (page: import("@playwright/test").Page, name: string) =>
  page
    .locator('section[data-slot="lane"]')
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

test.describe("kanban", () => {
  test("moves a card to another column with the mouse", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Write", column: "To do" }] });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Write"));

    await dragOver(page, card, lane(page, "In progress"));
    await page.mouse.up();
    await waitForDrop(card);

    await expect(lane(page, "In progress").locator(card)).toBeVisible();
    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("In progress");
  });

  test("takes a card into the column under the pointer", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Plan", column: "To do" },
        { title: "Write", column: "To do" },
        { title: "Test", column: "To do" },
        { title: "Review", column: "In progress" },
      ],
    });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Write"));
    const start = await middleOf(card);
    const target = await lane(page, "In progress").boundingBox();
    if (target === null) {
      throw new Error("In progress is not on the screen.");
    }

    // Just inside the column, below its card, while most of the dragged card is still over
    // the cards of the column it leaves.
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 });
    await page.mouse.move(target.x + 24, start.y, { steps: 20 });
    // The card and the stand-in dnd-kit lifts it from, both in the column now.
    await expect(lane(page, "To do").locator(card)).toHaveCount(0);
    await expect(lane(page, "In progress").locator(card)).toHaveCount(2);
    await page.mouse.up();
    await waitForDrop(card);

    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("In progress");
  });

  test("undoes a move with Ctrl+Z and redoes it with Ctrl+Y", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Write", column: "To do" }] });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Write"));
    await dragOver(page, card, lane(page, "In progress"));
    await page.mouse.up();
    await waitForDrop(card);
    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("In progress");

    await page.keyboard.press("Control+z");
    await expect(page.getByText(/^Undid moving #\d+ Write to In progress\.$/)).toBeVisible();
    await expect(lane(page, "To do").locator(card)).toBeVisible();
    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("To do");

    await page.keyboard.press("Control+y");
    await expect(page.getByText(/^Redid moving #\d+ Write to In progress\.$/)).toBeVisible();
    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("In progress");
  });

  test("moves a card with the keyboard", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Write", column: "To do" },
        { title: "Review", column: "In progress" },
      ],
    });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Write"));

    await card.focus();
    // At once, before React has shown the pick-up, which once broke the page on the drop.
    await page.keyboard.press("Space");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Space");
    await waitForDrop(card);

    await expect(lane(page, "In progress").locator(card)).toBeVisible();
    await expect.poll(async () => columnOf(await api.board(board.id), "Write")).toBe("In progress");
  });

  test("keeps a locked card out of later columns", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Build"));

    await dragOver(page, card, lane(page, "Done"));
    await expect(lane(page, "Done").getByText("Locked cards can't move here.")).toBeVisible();
    await page.mouse.up();
    await waitForDrop(card);

    await expect(lane(page, "To do").locator(card)).toBeVisible();
    expect(columnOf(await api.board(board.id), "Build")).toBe("To do");
  });

  test("shows a card where a column sorted by changes will have it, while dragged and after", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Oldest", column: "To do" },
        { title: "Older", column: "In progress" },
        { title: "Newer", column: "In progress" },
      ],
    });
    await page.goto(`/boards/${board.id}`);
    await page.getByRole("button", { name: "Sort column In progress: Custom order" }).click();
    await page
      .getByText(/modifi/i)
      .first()
      .click();
    await page.keyboard.press("Escape");
    const oldest = cardIn(page, board.card("Oldest"));
    const newer = cardIn(page, board.card("Newer"));
    const older = cardIn(page, board.card("Older"));
    const heights = async () => {
      const boxes = await Promise.all([newer, older].map((card) => card.boundingBox()));
      return boxes.map((box) => box?.y ?? 0);
    };
    const [firstPlace] = await heights();

    // Over the lower card: the moved card goes first all the same, pushing both down.
    await dragOver(page, oldest, older);
    await expect.poll(async () => (await heights())[0]).toBeGreaterThan((firstPlace ?? 0) + 30);
    await page.mouse.up();
    await waitForDrop(oldest);

    await expect
      .poll(async () => columnOf(await api.board(board.id), "Oldest"))
      .toBe("In progress");
    const top = (await oldest.boundingBox())?.y ?? Number.NaN;
    expect(top).toBeCloseTo(firstPlace ?? 0, 0);
    expect(Math.min(...(await heights()))).toBeGreaterThan(top);
  });

  test("scrolls sideways with a horizontal wheel, over cards too", async ({ page, makeBoard }) => {
    const board = await makeBoard({
      cards: Array.from({ length: 20 }, (_, index) => ({
        title: `Card ${index + 1}`,
        column: "To do",
      })),
    });
    await page.setViewportSize({ width: 800, height: 600 });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Card 3"));
    await card.hover();
    const before = (await card.boundingBox())?.x ?? 0;

    // Its column scrolls up and down by itself, and leaves the other direction to the board.
    await page.mouse.wheel(120, 0);

    await expect.poll(async () => (await card.boundingBox())?.x).toBeCloseTo(before - 120, 0);
  });

  test("drags the board with the mouse button the settings name", async ({ page, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    await page.setViewportSize({ width: 800, height: 600 });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Design"));
    /** How far a drag of 120px to the left with `button`, from the card, moves it. */
    const dragged = async (button: "middle" | "right") => {
      const before = (await card.boundingBox())?.x ?? Number.NaN;
      await card.hover();
      const { x, y } = await middleOf(card);
      await page.mouse.move(x, y);
      await page.mouse.down({ button });
      await page.mouse.move(x - 120, y, { steps: 5 });
      await page.mouse.up({ button });
      return Math.round(((await card.boundingBox())?.x ?? Number.NaN) - before);
    };
    expect(await dragged("middle")).toBe(0);
    expect(await dragged("right")).toBe(-120);
    await page.reload();

    await page.getByRole("button", { name: "End to end" }).last().click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Shortcuts" }).click();
    await settings.getByRole("button", { name: "Drag the board: Right button" }).click();
    await settings
      .getByRole("button", { name: "Drag the board: press the new keys" })
      .click({ button: "middle" });
    await expect(
      settings.getByRole("button", { name: "Drag the board: Middle button" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);

    expect(await dragged("right")).toBe(0);
    expect(await dragged("middle")).toBe(-120);
  });

  test("leaves the buttons inside cards to clicks", async ({ page, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    await page.goto(`/boards/${board.id}`);
    const card = cardIn(page, board.card("Build"));

    await card.getByRole("button", { name: /^Locked/ }).click();
    await expect(page.getByRole("button", { name: /Design/ }).last()).toBeVisible();
    await page.keyboard.press("Escape");

    await card.getByRole("button", { name: 'Edit "Build"' }).click();
    await expect(page.getByRole("dialog", { name: /Build/ })).toBeVisible();
    await expect(lane(page, "To do").locator(card)).toBeVisible();
  });
});
