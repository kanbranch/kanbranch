import type { Locator, Page } from "@playwright/test";
import { dragOver, middleOf, waitUntilStill } from "./drag";
import { cardIn, expect, test } from "./fixtures";

/** The handle a link leaves `card` from (`source`) or reaches it at (`target`). */
const handle = (card: Locator, type: "source" | "target") =>
  card.locator(`.react-flow__handle.${type}`);

/** Clicks the middle of a link's line, which selects it. */
async function clickLink(page: Page, link: Locator): Promise<void> {
  let point = { x: 0, y: 0 };
  // The tree draws its links again after a new layout, and one just replaced has no place on the
  // screen: look for it again.
  await expect(async () => {
    point = await link.locator("path.react-flow__edge-path").evaluate((path) => {
      const line = path as SVGPathElement;
      const middle = line.getPointAtLength(line.getTotalLength() / 2);
      const matrix = line.getScreenCTM();
      if (matrix === null || !line.isConnected) {
        throw new Error("The link is not drawn.");
      }
      return {
        x: middle.x * matrix.a + middle.y * matrix.c + matrix.e,
        y: middle.x * matrix.b + middle.y * matrix.d + matrix.f,
      };
    });
  }).toPass({ timeout: 5000 });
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

  test("moves cards by dragging, and keeps them in place when links change", async ({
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
      links: [["Design", "Build"]],
    });
    const spots = async () => (await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot);
    await page.goto(`/boards/${board.id}/tree`);
    const [design, build, tested] = ["Design", "Build", "Test"].map((title) =>
      cardIn(page, board.card(title)),
    ) as [Locator, Locator, Locator];
    await waitUntilStill(build);
    const start = await middleOf(tested);

    await page.mouse.move(start.x - 60, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 200, start.y + 130, { steps: 20 });
    await page.mouse.up();
    // The tree shows them before the API has them.
    await expect.poll(async () => (await spots()).includes(null)).toBe(false);
    const placed = await spots();
    for (const spot of placed) {
      expect(spot).not.toBeNull();
      expect([(spot?.x ?? 1) % 20, (spot?.y ?? 1) % 20].map(Math.abs)).toEqual([0, 0]);
    }

    await waitUntilStill(build);
    const before = [await middleOf(design), await middleOf(build), await middleOf(tested)];
    await dragOver(page, handle(build, "source"), handle(tested, "target"));
    await page.mouse.up();
    await expect(page.locator(".react-flow__edge")).toHaveCount(2);
    await waitUntilStill(tested);
    expect([await middleOf(design), await middleOf(build), await middleOf(tested)]).toEqual(before);
    expect(await spots()).toEqual(placed);

    // The right button pans, from a card too.
    await page.mouse.move(before[0]?.x ?? 0, before[0]?.y ?? 0);
    await page.mouse.down({ button: "right" });
    await page.mouse.move((before[0]?.x ?? 0) + 80, (before[0]?.y ?? 0) + 40, { steps: 8 });
    await page.mouse.up({ button: "right" });
    await waitUntilStill(design);
    expect((await middleOf(design)).x).toBeGreaterThan((before[0]?.x ?? 0) + 40);
    expect(await spots()).toEqual(placed);

    await page.keyboard.press("Control+z");
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving #3 Test in the tree.")).toBeVisible();
    expect(await spots()).toEqual([null, null, null]);
    await page.keyboard.press("Control+y");
    await expect(page.getByText("Redid moving #3 Test in the tree.")).toBeVisible();
    expect(await spots()).toEqual(placed);
  });

  test("keeps cards where they are when the first link is added", async ({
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
    const before = await middleOf(build);

    await dragOver(page, handle(design, "source"), handle(build, "target"));
    await page.mouse.up();
    await expect(page.locator(".react-flow__edge")).toHaveCount(1);
    await expect.poll(async () => (await api.board(board.id)).cards[0]?.treeSpot).not.toBeNull();
    await waitUntilStill(build);
    const after = await middleOf(build);
    // No further than the grid takes it.
    expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(10);
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(10);
  });

  test("selects cards like files, and moves them together", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: ["Design", "Build", "Test", "Ship"].map((title) => ({ title, column: "To do" })),
      links: [
        ["Design", "Build"],
        ["Build", "Test"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const cards = ["Design", "Build", "Test", "Ship"].map((title) =>
      cardIn(page, board.card(title)),
    ) as [Locator, Locator, Locator, Locator];
    const [design, build, tested, ship] = cards;
    const selected = page.locator(".react-flow__node.selected");
    await waitUntilStill(ship);
    const titles = async () =>
      (await selected.locator("p").allInnerTexts()).map((text) => text.split(/\s/)[0]).toSorted();

    await design.click({ position: { x: 100, y: 40 } });
    await tested.click({ position: { x: 100, y: 40 }, modifiers: ["Control"] });
    expect(await titles()).toEqual(["Design", "Test"]);
    await tested.click({ position: { x: 100, y: 40 }, modifiers: ["Control"] });
    expect(await titles()).toEqual(["Design"]);
    await design.click({ position: { x: 100, y: 40 } });
    await tested.click({ position: { x: 100, y: 40 }, modifiers: ["Shift"] });
    expect(await titles()).toEqual(["Build", "Design", "Test"]);
    await build.click({ position: { x: 100, y: 40 } });
    expect(await titles()).toEqual(["Build"]);

    // A box around everything, whose links Delete must leave alone.
    const boxes = await Promise.all(cards.map((card) => card.boundingBox()));
    const left = Math.min(...boxes.map((box) => box?.x ?? 0)) - 12;
    const top = Math.min(...boxes.map((box) => box?.y ?? 0)) - 30;
    const right = Math.max(...boxes.map((box) => (box?.x ?? 0) + (box?.width ?? 0)));
    const bottom = Math.max(...boxes.map((box) => (box?.y ?? 0) + (box?.height ?? 0)));
    await page.mouse.move(left, top);
    await page.mouse.down();
    await page.mouse.move(right - 60, bottom - 20, { steps: 15 });
    await page.mouse.up();
    await expect(selected).toHaveCount(4);
    await page.keyboard.press("Delete");
    await expect(page.locator(".react-flow__edge")).toHaveCount(2);

    // Dragging one of them takes the others along.
    const before = await Promise.all(cards.map(middleOf));
    const from = before[0] ?? { x: 0, y: 0 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 120, { steps: 15 });
    await page.mouse.up();
    await waitUntilStill(ship);
    const after = await Promise.all(cards.map(middleOf));
    for (const [index, { y }] of after.entries()) {
      expect(Math.abs(y - (before[index]?.y ?? 0) - 120)).toBeLessThanOrEqual(20);
    }
    const spots = async () => (await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot);
    await expect.poll(async () => (await spots()).includes(null)).toBe(false);
    const dragged = await spots();

    // Several presses of an arrow key are one move.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(spots)
      .toEqual(dragged.map((spot) => ({ x: spot?.x, y: (spot?.y ?? 0) + 40 })));
    await page.keyboard.press("Control+z");
    await expect(page.getByText("Undid moving 4 cards in the tree.")).toBeVisible();
    expect(await spots()).toEqual(dragged);

    // The background's left button no longer pans, and a click there unselects all.
    await page.mouse.click(right - 5, bottom + 150);
    await expect(selected).toHaveCount(0);
  });

  test("opens its menu on a right click, but not after panning, and adds groups from it", async ({
    page,
    makeBoard,
  }) => {
    const titles = ["Design", "Build", "Test"];
    const board = await makeBoard({ cards: titles.map((title) => ({ title, column: "To do" })) });
    await page.goto(`/boards/${board.id}/tree`);
    const [design, build, tested] = titles.map((title) => cardIn(page, board.card(title))) as [
      Locator,
      Locator,
      Locator,
    ];
    await waitUntilStill(design);
    // The help covers the first card.
    await page.getByRole("button", { name: "Close help" }).click();
    const menu = page.getByRole("menu");
    const selected = page.locator(".react-flow__node.selected");
    /** Presses the right button on `card` and moves it by `by` pixels before letting go. */
    const rightPress = async (card: Locator, by: number) => {
      const { x, y } = await middleOf(card);
      await page.mouse.move(x, y);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(x + by, y, { steps: 8 });
      await page.mouse.up({ button: "right" });
    };

    await rightPress(design, 80);
    await waitUntilStill(design);
    await expect(menu).toHaveCount(0);

    // On selected cards, it is about all of them, and on another, about that one.
    await design.click({ position: { x: 60, y: 14 } });
    await build.click({ position: { x: 60, y: 14 }, modifiers: ["Control"] });
    await rightPress(build, 0);
    await expect(page.getByRole("menuitem", { name: "New group with 2 cards..." })).toBeVisible();
    await expect(selected).toHaveCount(2);
    await rightPress(tested, 0);
    await expect(page.getByRole("menuitem", { name: "New group with this card..." })).toBeVisible();
    await expect(page.getByRole("menuitem")).toHaveCount(1);
    await expect(selected).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);

    // Without any selected, an empty one goes where the menu opened.
    await page.mouse.click(300, 560);
    await expect(selected).toHaveCount(0);
    const corner = { x: 300, y: 560 };
    await page.mouse.click(corner.x, corner.y, { button: "right" });
    await page.getByRole("menuitem", { name: "New group...", exact: true }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Later");
    await page.keyboard.press("Enter");
    const box = await page.getByRole("region", { name: "Group Later" }).boundingBox();
    expect(Math.abs((box?.x ?? 0) - corner.x)).toBeLessThanOrEqual(11);
    expect(Math.abs((box?.y ?? 0) - corner.y)).toBeLessThanOrEqual(11);
  });

  test("glides when its buttons zoom and fit the view", async ({ page, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const width = async () => (await design.boundingBox())?.width ?? 0;
    const full = await width();
    /** The different widths the card shows at, frame by frame, after pressing a button. */
    const widthsAfter = async (name: string, presses = 1) => {
      const zooms = name !== "Fit view";
      if (zooms) {
        await page.getByRole("button", { name: /^Zoom: / }).click();
      }
      const button = page.getByRole(zooms ? "menuitem" : "button", { name, exact: true });
      const widths = await design.evaluate(
        async (card, { element, times }) => {
          for (let press = 0; press < times; press += 1) {
            (element as HTMLElement).click();
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          const widths = new Set<number>();
          const end = performance.now() + 500;
          while (performance.now() < end) {
            widths.add(card.getBoundingClientRect().width);
            await new Promise(requestAnimationFrame);
          }
          return [...widths];
        },
        { element: await button.elementHandle(), times: presses },
      );
      if (zooms) {
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
      }
      return widths;
    };

    // Quick presses add up, though each cuts the last one's animation short.
    const zoomed = await widthsAfter("Zoom in", 3);
    expect(zoomed.length).toBeGreaterThan(3);
    expect(zoomed.at(-1)).toBeCloseTo(full * 1.2 ** 3, 0);
    // The next one starts from there.
    expect((await widthsAfter("Zoom out")).at(-1)).toBeCloseTo(full * 1.2 ** 2, 0);
    const fitted = await widthsAfter("Fit view");
    expect(fitted.length).toBeGreaterThan(3);
    expect(fitted.at(-1)).toBeCloseTo(full, 0);

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await widthsAfter("Zoom out")).length).toBeLessThanOrEqual(2);

    await page.getByRole("button", { name: /^Zoom: / }).click();
    await page.getByRole("menuitem", { name: "50%" }).click();
    await expect(page.getByRole("button", { name: "Zoom: 50%" })).toBeVisible();
  });

  test("zooms around the middle of the tree with the wheel over the zoom", async ({
    page,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const start = await middleOf(design);
    const width = async () => (await design.boundingBox())?.width ?? 0;
    const full = await width();
    /** The middle of what the sidebar and the page's bar leave of the tree. */
    const middle = await page.locator(".react-flow").evaluate((tree) => {
      const { right, bottom } = tree.getBoundingClientRect();
      const styles = getComputedStyle(tree);
      const covered = (edge: string) =>
        Number.parseFloat(styles.getPropertyValue(`--content-covered-${edge}`));
      return { x: (covered("left") + right) / 2, y: (covered("top") + bottom) / 2 };
    });
    /** Checks the card went away from the middle, or closer to it, as much as it grew or shrank. */
    const expectZoomedAroundMiddle = async () => {
      const now = await middleOf(design);
      const by = (await width()) / full;
      expect(Math.abs(now.x - (middle.x + (start.x - middle.x) * by))).toBeLessThan(2);
      expect(Math.abs(now.y - (middle.y + (start.y - middle.y) * by))).toBeLessThan(2);
    };

    const zoom = page.getByRole("button", { name: /^Zoom: / });
    await zoom.hover();
    await page.mouse.wheel(0, -100);
    await expect.poll(width).toBeGreaterThan(full);
    await expectZoomedAroundMiddle();
    await page.mouse.wheel(0, 300);
    await expect.poll(width).toBeLessThan(full);
    await expectZoomedAroundMiddle();
    await page.mouse.wheel(0, 5000);
    await expect(page.getByRole("button", { name: "Zoom: 20%" })).toBeVisible();

    await zoom.click();
    await page.getByRole("menuitem", { name: "200%" }).click();
    await expect(page.getByRole("button", { name: "Zoom: 200%" })).toBeVisible();
    await waitUntilStill(design);
    await expectZoomedAroundMiddle();
  });

  test("switches between selecting and dragging the tree", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const selectMode = page.getByRole("button", { name: "Select mode" });
    const dragMode = page.getByRole("button", { name: "Drag mode" });
    /** The cursor over the middle of the card, or over the background beside it. */
    const cursorAt = async (where: "card" | "background") => {
      const { x, y } = await middleOf(design);
      return page.evaluate(
        ([left, top]) => {
          const element = document.elementFromPoint(left, top);
          return element === null
            ? ""
            : getComputedStyle(element, element.matches(".react-flow__pane") ? "::before" : null)
                .cursor;
        },
        [where === "card" ? x : x + 300, y] as const,
      );
    };
    await expect(selectMode).toHaveAttribute("aria-pressed", "true");
    expect(await cursorAt("background")).toBe("default");

    // The right button pans, with a closed hand meanwhile.
    const start = await middleOf(design);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down({ button: "right" });
    expect(await cursorAt("card")).toBe("grabbing");
    expect(await cursorAt("background")).toBe("grabbing");
    await page.mouse.up({ button: "right" });
    // A press that doesn't move opens the menu, and selects the card.
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    expect(await cursorAt("background")).toBe("default");
    await page.mouse.click(start.x + 300, start.y);
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);

    await page.keyboard.press("d");
    await expect(dragMode).toHaveAttribute("aria-pressed", "true");
    expect(await cursorAt("background")).toBe("grab");
    expect(await cursorAt("card")).toBe("grab");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 120, start.y + 60, { steps: 8 });
    expect(await cursorAt("card")).toBe("grabbing");
    await page.mouse.up();
    const panned = await middleOf(design);
    expect(panned.x).toBeCloseTo(start.x + 120, -1);
    expect((await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot)).toEqual([null, null]);
    await expect(page.locator(".react-flow__node.selected")).toHaveCount(0);

    await page.keyboard.press("f");
    await waitUntilStill(design);
    expect((await middleOf(design)).x).toBeCloseTo(start.x, -1);

    // Cards still open, and the keys are letters in the window's fields.
    await design.dblclick({ position: { x: 100, y: 40 } });
    const cardWindow = page.getByRole("dialog");
    await expect(cardWindow).toBeVisible();
    await page.keyboard.press("s");
    await page.keyboard.press("Escape");
    await expect(cardWindow).toHaveCount(0);
    await expect(dragMode).toHaveAttribute("aria-pressed", "true");

    // This browser remembers the mode.
    await page.reload();
    await expect(dragMode).toHaveAttribute("aria-pressed", "true");
    await selectMode.click();
    await expect(selectMode).toHaveAttribute("aria-pressed", "true");
  });

  test("drags the tree with the key and keeps the shortcuts the viewer chose", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const start = await middleOf(design);
    /** Drags the card, or the tree by it, and says how far the card went. */
    const dragged = async () => {
      const from = await middleOf(design);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 104, from.y + 52, { steps: 8 });
      await page.mouse.up();
      return Math.round((await middleOf(design)).x - from.x);
    };

    await page.getByRole("button", { name: "End to end" }).last().click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Shortcuts" }).click();
    const inSelectMode = settings.getByRole("region", { name: "Tree in select mode" });
    await inSelectMode.getByRole("button", { name: "Drag the tree: Right button" }).click();
    await page.keyboard.press("Space");
    await expect(inSelectMode.getByRole("button", { name: "Drag the tree: Space" })).toBeVisible();
    await settings.getByRole("button", { name: "Fit the tree in view: F" }).click();
    await page.keyboard.press("g");
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);

    await page.locator(".react-flow__pane").click({ position: { x: 700, y: 600 } });
    await page.keyboard.down("Space");
    expect(await dragged()).toBe(104);
    await page.keyboard.up("Space");
    expect((await api.board(board.id)).cards[0]?.treeSpot).toBeNull();

    await page.keyboard.press("f");
    expect((await middleOf(design)).x).toBeCloseTo(start.x + 104, -1);
    await page.keyboard.press("g");
    await waitUntilStill(design);
    expect((await middleOf(design)).x).toBeCloseTo(start.x, -1);

    // Without the key, the left button moves the card again.
    await dragged();
    await expect.poll(async () => (await api.board(board.id)).cards[0]?.treeSpot).not.toBeNull();
  });

  test("scrolls or zooms with the wheel, as the settings say", async ({ page, makeBoard }) => {
    const board = await makeBoard({ cards: [{ title: "Design", column: "To do" }] });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    /** How far a turn of the wheel over the card moves it, and how much wider it gets. */
    const turned = async (x: number, y: number) => {
      const before = await design.boundingBox();
      const over = await middleOf(design);
      await page.mouse.move(over.x, over.y);
      await page.mouse.wheel(x, y);
      await waitUntilStill(design);
      const after = await design.boundingBox();
      if (before === null || after === null) throw new Error("The card is not on the screen.");
      return {
        x: Math.round(after.x - before.x),
        y: Math.round(after.y - before.y),
        wider: Math.round(after.width - before.width),
      };
    };

    expect(await turned(80, 0)).toEqual({ x: -80, y: 0, wider: 0 });
    await page.keyboard.down("Shift");
    expect(await turned(0, -80)).toEqual({ x: 80, y: 0, wider: 0 });
    await page.keyboard.up("Shift");
    expect((await turned(0, 100)).wider).toBeLessThan(0);

    await page.getByRole("button", { name: "End to end" }).last().click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "Shortcuts" }).click();
    const inSelectMode = settings.getByRole("region", { name: "Tree in select mode" });
    await inSelectMode.getByLabel("Mouse wheel", { exact: true }).click();
    await page.getByRole("option", { name: "Scroll up and down" }).click();
    await inSelectMode.getByRole("button", { name: "Horizontal scroll modifier: Shift" }).click();
    await page.keyboard.press("x");
    await expect(
      inSelectMode.getByRole("button", { name: "Horizontal scroll modifier: X" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);

    expect(await turned(0, 100)).toEqual({ x: 0, y: -100, wider: 0 });
    await page.keyboard.down("x");
    expect(await turned(0, 100)).toEqual({ x: -100, y: 0, wider: 0 });
    await page.keyboard.up("x");
    expect(await turned(80, 0)).toEqual({ x: -80, y: 0, wider: 0 });
    await page.keyboard.down("Control");
    expect((await turned(0, -100)).wider).toBeGreaterThan(0);
    await page.keyboard.up("Control");
    // Zooming took the place of what the wheel does now.
    await page.keyboard.down("Alt");
    expect((await turned(0, 100)).wider).toBeLessThan(0);
    await page.keyboard.up("Alt");

    // The other mode has a wheel of its own.
    await page.keyboard.press("d");
    expect((await turned(0, -100)).wider).toBeGreaterThan(0);
  });

  test("highlights the links and cards that block a locked card", async ({ page, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Spec", column: "Done" },
        { title: "Build", column: "To do" },
      ],
      links: [
        ["Design", "Build"],
        ["Spec", "Build"],
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const blocking = page.locator(".react-flow__edge path[data-blocking]");

    await cardIn(page, board.card("Build"))
      .getByRole("button", { name: /^Locked/ })
      .hover();
    const list = page.getByRole("dialog", { name: "Blocked by" });
    await expect(blocking).toHaveCount(1);
    await list.getByRole("button", { name: /Design/ }).hover();
    await expect(page.locator("[data-pointed]")).toHaveCount(1);
    await expect(page.locator("[data-pointed]")).toContainText("Design");

    await page.mouse.move(700, 650);
    await expect(list).toHaveCount(0);
    await expect(blocking).toHaveCount(0);
    await expect(page.locator("[data-pointed]")).toHaveCount(0);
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

  test("keeps each board view as the viewer left it when switching between them", async ({
    page,
    makeBoard,
  }) => {
    const titles = Array.from({ length: 20 }, (_, index) => `Task ${index + 1}`);
    const board = await makeBoard({
      cards: titles.map((title) => ({ title, column: "To do" })),
      links: [["Task 1", "Task 2"]],
    });
    await page.setViewportSize({ width: 900, height: 600 });
    await page.goto(`/boards/${board.id}`);
    const lanes = page.locator(".kanban-lanes");
    const todo = page.getByRole("region", { name: "To do" }).locator("ol");
    await expect(todo.getByText("Task 20")).toHaveCount(1);
    await todo.evaluate((list) => {
      list.scrollTop = 300;
    });
    await lanes.evaluate((row) => {
      row.scrollLeft = 200;
    });

    await page.getByRole("link", { name: "Tree" }).click();
    const viewport = page.locator(".react-flow__viewport");
    await waitUntilStill(cardIn(page, board.card("Task 1")));
    await page.getByRole("button", { name: /^Zoom: / }).click();
    await page.getByRole("menuitem", { name: "Zoom in" }).click();
    await page.keyboard.press("Escape");
    await waitUntilStill(cardIn(page, board.card("Task 1")));
    const transform = await viewport.evaluate(
      (element) => (element as HTMLElement).style.transform,
    );

    await page.getByRole("link", { name: "Kanban" }).click();
    await expect.poll(() => todo.evaluate((list) => list.scrollTop)).toBe(300);
    expect(await lanes.evaluate((row) => row.scrollLeft)).toBe(200);

    await page.getByRole("link", { name: "Tree" }).click();
    await expect
      .poll(() => viewport.evaluate((element) => (element as HTMLElement).style.transform))
      .toBe(transform);
  });

  test("shows the card whose window is open when switching to it, close enough to read", async ({
    page,
    makeBoard,
  }) => {
    // A long chain, which the tree fits far out.
    const titles = Array.from({ length: 12 }, (_, index) => `Step ${index + 1}`);
    const board = await makeBoard({
      cards: titles.map((title) => ({ title, column: "To do" })),
      links: titles.slice(1).map((title, index) => [titles[index] ?? "", title] as const),
    });
    await page.goto(`/boards/${board.id}`);
    await cardIn(page, board.card("Step 6")).getByRole("button", { name: 'Edit "Step 6"' }).click();
    const dialog = page.getByRole("dialog", { name: /Step 6/ });
    await expect(dialog).toBeVisible();

    await page.getByRole("link", { name: "Tree" }).click();
    const card = cardIn(page, board.card("Step 6"));
    await expect(card).toHaveAttribute("data-shown", "held");
    await waitUntilStill(card);
    const [shown, window] = await Promise.all([card.boundingBox(), dialog.boundingBox()]);
    if (shown === null || window === null) throw new Error("The card or its window is not shown.");
    expect(shown.width).toBeGreaterThan(150);
    expect(shown.x + shown.width <= window.x || shown.x >= window.x + window.width).toBe(true);
  });

  test("follows a selected link to the card at either end", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: [
        { title: "Design", column: "To do" },
        { title: "Build", column: "To do" },
      ],
      links: [["Design", "Build"]],
    });
    await api.call("PUT", `/api/v1/boards/${board.id}/tree-spots`, {
      spots: [
        { cardId: board.card("Design").id, spot: { x: 0, y: 0 } },
        { cardId: board.card("Build").id, spot: { x: 1200, y: 600 } },
      ],
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    const build = cardIn(page, board.card("Build"));
    await waitUntilStill(build);
    const startedAt = await middleOf(build);

    await clickLink(page, page.locator(".react-flow__edge"));
    await expect(page.getByRole("button", { name: "Remove link" })).toBeVisible();
    await page.getByRole("button", { name: 'Go to "Build"' }).click();
    await expect(page.locator(".react-flow__node", { has: build })).toBeFocused();
    await waitUntilStill(build);
    expect((await middleOf(build)).x).toBeLessThan(startedAt.x - 100);

    await page.getByRole("button", { name: 'Go to "Design"' }).click();
    await expect(page.locator(".react-flow__node", { has: design })).toBeFocused();
  });
});

test.describe("the tree by touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("opens its menu on a long press, but not on a drag", async ({ page, api, makeBoard }) => {
    const board = await makeBoard({
      cards: ["Design", "Build"].map((title) => ({ title, column: "To do" })),
    });
    await page.goto(`/boards/${board.id}/tree`);
    const design = cardIn(page, board.card("Design"));
    await waitUntilStill(design);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at === undefined ? [] : [at] });
    const spots = async () => (await api.board(board.id)).cards.map(({ treeSpot }) => treeSpot);
    const menu = page.getByRole("menu");

    const start = await middleOf(design);
    await touch("touchStart", start);
    await expect(page.getByRole("menuitem", { name: "New group with this card..." })).toBeVisible();
    // The finger that opened it neither drags the card nor closes the menu.
    await touch("touchMove", { x: start.x + 60, y: start.y + 60 });
    await touch("touchEnd");
    await page.waitForTimeout(300);
    await expect(menu).toBeVisible();
    expect(await middleOf(design)).toEqual(start);
    expect(await spots()).toEqual([null, null]);
    await page.getByRole("menuitem", { name: "New group with this card..." }).tap();
    await page.getByRole("textbox", { name: "Name" }).fill("Later");
    await page.keyboard.press("Enter");
    const group = page.getByRole("region", { name: "Group Later" });
    await expect(group).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await touch("touchStart", await middleOf(design));
    for (const step of [20, 40, 60]) {
      await touch("touchMove", { x: start.x + step, y: start.y });
    }
    await page.waitForTimeout(700);
    await expect(menu).toHaveCount(0);
    await touch("touchEnd");

    await touch(
      "touchStart",
      await middleOf(group.getByRole("button", { name: "Later", exact: true })),
    );
    await expect(menu).toBeVisible();
    await touch("touchEnd");
    await page.getByRole("menuitem", { name: "Delete group" }).tap();
    await expect(group).toHaveCount(0);
  });
});
