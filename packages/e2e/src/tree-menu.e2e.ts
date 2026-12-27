import { middleOf, waitUntilStill } from "./drag";
import { cardIn, expect, test } from "./fixtures";

const GROUP = { y: 200, width: 400, height: 240 };

test.describe("groups and menus of the tree", () => {
  test("brings a group pressed on its bar in front of the one over it", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "In Alpha", column: "To do" },
        { title: "In Beta", column: "To do" },
      ],
    });
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: board.card("Design").id, spot: { x: 200, y: 240 } },
        { cardId: board.card("In Alpha").id, spot: { x: 60, y: 340 } },
        { cardId: board.card("In Beta").id, spot: { x: 300, y: 340 } },
      ],
    });
    const groups = [
      { id: "g1", name: "Alpha", x: 0, ...GROUP },
      { id: "g2", name: "Beta", x: 200, ...GROUP },
    ];
    await api.call("PUT", `/api/v1/boards/${board.id}/preferences/tree-own`, {
      value: JSON.stringify({ groups, savedId: null }),
    });
    await page.goto(`/boards/${board.id}/tree`);
    await waitUntilStill(cardIn(page, board.card("Design")));
    const levelOf = (name: string) =>
      page
        .getByRole("region", { name: `Group ${name}` })
        .evaluate((group) => Number(getComputedStyle(group).zIndex));
    const cardLevelOf = (title: string) =>
      page
        .locator(".react-flow__node")
        .filter({ hasText: title })
        .evaluate((node) => Number(getComputedStyle(node).zIndex));
    /** The name of the group the account keeps in front: the last of its list. */
    const savedInFront = async () => {
      const { items } = await api.call<{ items: { name: string; value: string }[] }>(
        "GET",
        "/api/v1/preferences",
      );
      const own = items.find(({ name }) => name === "tree-own");
      return own && JSON.parse(own.value).groups.at(-1).name;
    };
    expect(await levelOf("Beta")).toBeGreaterThan(await levelOf("Alpha"));
    expect(await cardLevelOf("In Beta")).toBeGreaterThan(await cardLevelOf("In Alpha"));

    // By a click on its background too, right of the other.
    const beta = await page.getByRole("region", { name: "Group Beta" }).boundingBox();
    if (beta === null) throw new Error("Beta is not on the screen.");
    const betaBackground = { x: beta.x + beta.width - 30, y: beta.y + beta.height - 30 };

    // The same press goes on to drag it.
    const alpha = page.getByRole("button", { name: "Alpha", exact: true });
    const start = await middleOf(alpha);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await expect.poll(async () => (await levelOf("Alpha")) > (await levelOf("Beta"))).toBe(true);
    // Its cards come with it.
    expect(await cardLevelOf("In Alpha")).toBeGreaterThan(await cardLevelOf("In Beta"));
    await page.mouse.move(start.x + 40, start.y + 60, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await middleOf(alpha)).y).toBeGreaterThan(start.y + 30);
    await expect(page.locator(".moving-group")).toHaveCount(0);

    // Its name shows over the one in front.
    await expect(page.getByRole("button", { name: "Beta", exact: true })).toBeVisible();
    await page.mouse.click(betaBackground.x, betaBackground.y);
    await expect.poll(async () => (await levelOf("Beta")) > (await levelOf("Alpha"))).toBe(true);
    await expect.poll(savedInFront).toBe("Beta");
    await page.mouse.click(start.x + 40, start.y + 220);
    await expect.poll(async () => (await levelOf("Alpha")) > (await levelOf("Beta"))).toBe(true);
    await expect.poll(savedInFront).toBe("Alpha");

    await page.reload();
    await waitUntilStill(cardIn(page, board.card("Design")));
    expect(await levelOf("Alpha")).toBeGreaterThan(await levelOf("Beta"));
  });

  test("locks a group and its cards where they are, until unlocked", async ({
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
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: board.card("Design").id, spot: { x: 40, y: 260 } },
        { cardId: board.card("Build").id, spot: { x: 500, y: 260 } },
      ],
    });
    await api.call("PUT", `/api/v1/boards/${board.id}/preferences/tree-own`, {
      value: JSON.stringify({
        groups: [{ id: "g1", name: "Alpha", x: 0, ...GROUP }],
        savedId: null,
      }),
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(design);
    const group = page.getByRole("region", { name: "Group Alpha" });
    const name = page.getByRole("button", { name: "Alpha", exact: true });
    const lockIcon = group.getByRole("img", { name: "Locked" });

    await name.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Lock group" }).click();
    await expect(lockIcon).toBeVisible();
    await expect(page.getByRole("button", { name: "Resize group Alpha" })).toHaveCount(0);
    await expect(page.locator(".moving-group")).toHaveCount(0);

    const drag = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 100, { steps: 10 });
      await page.mouse.up();
    };
    const before = await Promise.all([group.boundingBox(), design.boundingBox()]);
    const bar = await middleOf(name);
    await drag(bar.x, bar.y);
    const card = await middleOf(design);
    await drag(card.x - 60, card.y);
    await name.focus();
    await page.keyboard.press("ArrowDown");
    // Selected together with a card that is free, it stays while that one moves.
    await design.click({ position: { x: 60, y: 14 } });
    await build.click({ position: { x: 60, y: 14 }, modifiers: ["Control"] });
    const free = await middleOf(build);
    await drag(free.x - 60, free.y);
    await expect
      .poll(async () => (await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot))
      .toEqual(
        expect.arrayContaining([
          { x: 40, y: 260 },
          { x: 500, y: 360 },
        ]),
      );
    expect(await Promise.all([group.boundingBox(), design.boundingBox()])).toEqual(before);

    await page.reload();
    await expect(lockIcon).toBeVisible();
    await waitUntilStill(design);
    await name.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Unlock group" }).click();
    await expect(lockIcon).toHaveCount(0);
    await expect(page.locator(".moving-group")).toHaveCount(0);
    const unlocked = await middleOf(design);
    await drag(unlocked.x - 60, unlocked.y);
    await expect.poll(async () => (await middleOf(design)).y).toBeGreaterThan(unlocked.y + 50);
  });

  test("adds a card where its menu was opened, and takes it back", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    await page.getByRole("button", { name: /^Arrange cards: / }).click();
    await page
      .getByRole("group", { name: "Arrange by" })
      .getByRole("menuitemradio", { name: "Links" })
      .click();
    await page.keyboard.press("Escape");

    const add = async (title: string, at: { x: number; y: number }) => {
      await page.mouse.click(at.x, at.y, { button: "right" });
      await page.getByRole("menuitem", { name: "Add card" }).click();
      const dialog = page.getByRole("dialog", { name: "New card" });
      const titleField = dialog.getByRole("textbox", { name: "Title" });
      await expect(titleField).toBeFocused();
      await expect(page.locator("[role=menu]")).toHaveCount(0);
      await expect(titleField).toBeFocused();
      await page.keyboard.type(title);
      await page.keyboard.press("Enter");
      await expect(dialog).toHaveCount(0);
    };
    const spotOf = async (title: string) =>
      (await api.board(board.id)).cards.find((card) => card.title === title)?.treeSpot;

    // Closed without a choice, the menu leaves the focus where it was: on nothing.
    await page.mouse.click(300, 300);
    await page.mouse.click(700, 560, { button: "right" });
    await expect(page.getByRole("menuitem", { name: "Add card" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[role=menu]")).toHaveCount(0);
    await expect(page.locator("a:focus")).toHaveCount(0);

    // Laid out by the tree, which stays automatic.
    await add("Automatic", { x: 700, y: 560 });
    await expect(page.getByText("Automatic", { exact: true })).toBeVisible();
    expect(await spotOf("Automatic")).toBeNull();

    // A card moved by hand makes the arrangement the viewer's own.
    await waitUntilStill(design);
    const from = await middleOf(design);
    await page.mouse.move(from.x - 60, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 60, from.y - 60, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => spotOf("Design")).not.toBeNull();
    await expect(page.getByRole("button", { name: "Arrange cards: Custom" })).toBeVisible();
    await waitUntilStill(design);

    const at = { x: 700, y: 600 };
    await add("Placed", at);
    await expect.poll(() => spotOf("Placed")).toBeTruthy();
    const placed = page.locator("[data-card-id]").filter({ hasText: "Placed" });
    await waitUntilStill(placed);
    const box = await placed.boundingBox();
    // On the grid, so up to half a step away.
    expect(Math.abs((box?.x ?? 0) - at.x)).toBeLessThanOrEqual(12);
    expect(Math.abs((box?.y ?? 0) - at.y)).toBeLessThanOrEqual(12);

    await page.keyboard.press("Control+z");
    await expect(placed).toHaveCount(0);
  });

  test("keeps the arrangements open while one is deleted", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    for (const name of ["Release", "Team"]) {
      await api.call("POST", `/api/v1/boards/${board.id}/saved-trees`, {
        name,
        spots: {},
        groups: [],
      });
    }
    await page.goto(`/boards/${board.id}/tree`);
    await page.getByRole("button", { name: /^Arrange cards: / }).click();
    const menu = page.getByRole("menu");

    await menu.getByRole("menuitem", { name: "Delete arrangement Team" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(menu.getByRole("menuitemradio", { name: "Team" })).toHaveCount(0);
    await expect(menu.getByRole("menuitemradio", { name: "Release" })).toBeVisible();

    await menu.getByRole("menuitem", { name: "Delete arrangement Release" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(menu.getByRole("menuitemradio", { name: "Release" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  test("moves and deletes the cards its menu is opened on, each in one step", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
        { title: "Ship", column: "To do" },
      ],
      links: [
        ["Design", "Build"],
        ["Build", "Ship"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(build);
    const columnsNow = async () => {
      const { cards, columns } = await api.board(board.id);
      return Object.fromEntries(
        cards.map((card) => [card.title, columns.find(({ id }) => id === card.columnId)?.name]),
      );
    };
    const openMenuOn = (title: string) =>
      cardIn(page, board.card(title)).click({ position: { x: 60, y: 14 }, button: "right" });

    // Build waits on Design, so alone it can't be done.
    await openMenuOn("Build");
    await page.getByRole("menuitem", { name: "Change column" }).hover();
    await expect(page.getByRole("menuitemradio", { name: "Done" })).toBeDisabled();
    // The columns close first, then the menu.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await cardIn(page, board.card("Design")).click({ position: { x: 60, y: 14 } });
    await build.click({ position: { x: 60, y: 14 }, modifiers: ["Control"] });
    await openMenuOn("Build");
    await page.getByRole("menuitem", { name: "Change column" }).hover();
    await page.getByRole("menuitemradio", { name: "Done" }).click();
    await expect.poll(columnsNow).toEqual({ Design: "Done", Build: "Done", Ship: "To do" });
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving 2 cards.")).toBeVisible();
    expect(await columnsNow()).toEqual({ Design: "To do", Build: "To do", Ship: "To do" });

    await openMenuOn("Build");
    await page.getByRole("menuitem", { name: "Delete 2 cards" }).click();
    const question = page.getByRole("alertdialog", { name: "Delete 2 cards?" });
    await expect(question.getByText("1 card requires them")).toBeVisible();
    await question.getByRole("button", { name: "Delete" }).click();
    await expect.poll(columnsNow).toEqual({ Ship: "To do" });
    await expect(question).toHaveCount(0);
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid deleting 2 cards.")).toBeVisible();
    const { dependencies } = await api.board(board.id);
    expect(dependencies).toHaveLength(2);
  });
});
