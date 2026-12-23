import type { BoardDetail, Card, IssuedApiToken } from "@kanbranch/api-client";
import type { Page } from "@playwright/test";
import { dragOver, waitForDrop } from "./drag";
import { cardIn, expect, test } from "./fixtures";

const lane = (page: Page, name: string) =>
  page
    .locator('section[data-slot="lane"]')
    .filter({ has: page.getByRole("heading", { name, exact: true }) });

/** The titles of the cards in the column named `column`, in the order `board` gives them. */
function titlesIn(board: BoardDetail, column: string): string[] {
  const columnId = board.columns.find(({ name }) => name === column)?.id;
  return board.cards.filter((card) => card.columnId === columnId).map(({ title }) => title);
}

/** The titles of the cards the page shows in the column named `column`, top to bottom. */
async function titlesShown(page: Page, column: string, cards: readonly Card[]): Promise<string[]> {
  const ids = await lane(page, column)
    .locator("[data-card-id]")
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-card-id")));
  return ids.map((id) => cards.find((card) => card.id === id)?.title ?? `unknown ${id}`);
}

test.describe("own order", () => {
  test("keeps each one's order of a column, the cards new to it first", async ({
    page,
    api,
    makeBoard,
  }) => {
    const board = await makeBoard({
      cards: [
        { title: "Plan", column: "To do" },
        { title: "Write", column: "To do" },
        { title: "Test", column: "To do" },
      ],
    });
    const { workspaceId, columns } = await api.board(board.id);
    const { token } = await api.call<{ token: IssuedApiToken }>(
      "POST",
      `/api/v1/workspaces/${workspaceId}/agents`,
      {
        name: "Helper",
        role: "member",
      },
    );
    const agent = api.withToken(token.secret);
    const toDo = columns.find(({ name }) => name === "To do")?.id;
    const added = await agent.call<Card>("POST", `/api/v1/boards/${board.id}/cards`, {
      title: "Added by the agent",
      columnId: toDo,
    });
    const agentOrder = titlesIn(await agent.board(board.id), "To do");
    const cards = [board.card("Plan"), board.card("Write"), board.card("Test"), added];

    await page.goto(`/boards/${board.id}`);
    await expect
      .poll(() => titlesShown(page, "To do", cards))
      .toEqual(["Added by the agent", "Plan", "Write", "Test"]);

    const dragged = cardIn(page, board.card("Test"));
    await dragOver(page, dragged, cardIn(page, board.card("Plan")));
    await page.mouse.up();
    await waitForDrop(dragged);

    const ordered = ["Added by the agent", "Test", "Plan", "Write"];
    await expect.poll(() => titlesShown(page, "To do", cards)).toEqual(ordered);
    await expect.poll(async () => titlesIn(await api.board(board.id), "To do")).toEqual(ordered);
    await page.reload();
    await expect.poll(() => titlesShown(page, "To do", cards)).toEqual(ordered);
    expect(titlesIn(await agent.board(board.id), "To do")).toEqual(agentOrder);
  });
});
