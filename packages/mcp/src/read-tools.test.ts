import { describe, expect, it } from "vitest";
import { IDS } from "./fixture";
import { fakeApi, json, useMcpClients } from "./testing";
import { type BoardView, boardViewSchema } from "./views";

/** The first card of the first column in a get_board result. */
function firstCardOf(result: {
  structuredContent?: unknown;
}): BoardView["columns"][number]["cards"][number] {
  const card = boardViewSchema.parse(result.structuredContent).columns[0]?.cards[0];
  if (card === undefined) {
    throw new Error("The board's first column has no card.");
  }
  return card;
}

describe("read tools", () => {
  const connect = useMcpClients();

  it("list_boards lists boards by workspace, with its description and the agent's role", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({ name: "list_boards", arguments: {} });

    expect(result.structuredContent).toEqual({
      workspaces: [
        {
          id: IDS.workspace,
          name: "Acme",
          description: "Our **product** work. Tag bugs `bug`.",
          role: "member",
          boards: [{ id: IDS.board, name: "Launch plan" }],
        },
      ],
    });
  });

  it("get_board shows the board column by column", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({ name: "get_board", arguments: { boardId: IDS.board } });

    expect(result.structuredContent).toMatchObject({
      name: "Launch plan",
      lockPolicy: "block",
      columns: [{ name: "To do" }, { name: "Doing" }, { name: "Done" }],
    });
    expect(firstCardOf(result)).toMatchObject({
      title: "Write the docs",
      description: "About Write the docs.",
    });
  });

  it("get_board gives whole descriptions when asked", async () => {
    const api = fakeApi();
    const long = `Plan it.\n\n${"word ".repeat(60)}`;
    api.board.cards = api.board.cards.map((card) =>
      card.id === IDS.docs ? { ...card, description: long } : card,
    );
    const client = await connect(api.send);

    const call = (fullDescriptions?: boolean) =>
      client.callTool({ name: "get_board", arguments: { boardId: IDS.board, fullDescriptions } });

    expect(firstCardOf(await call()).description).toMatch(/^Plan it\. word .*…$/);
    expect(firstCardOf(await call(true)).description).toBe(long);
  });

  it("list_ready_cards lists unlocked cards in progress and ready to start", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({
      name: "list_ready_cards",
      arguments: { boardId: IDS.board },
    });

    expect(result.structuredContent).toMatchObject({
      inProgress: [{ title: "Build the API" }],
      canStart: [{ title: "Write the docs" }],
    });
  });

  it("find_cards looks for the words in the agent's workspace, asking for one more card", async () => {
    const api = fakeApi().on(`GET /api/v1/workspaces/${IDS.workspace}/cards`, () =>
      json({
        items: [
          {
            id: IDS.docs,
            number: 3,
            boardId: IDS.board,
            columnId: IDS.todo,
            title: "Write the docs",
            description: "Say how to sign in.",
            boardName: "Launch plan",
            columnName: "To do",
            category: "not_started",
            createdAt: "2026-12-19T10:00:00.000Z",
            updatedAt: "2026-12-19T10:00:00.000Z",
          },
        ],
      }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "find_cards",
      arguments: { words: " sign in ", limit: 5 },
    });

    expect(result.structuredContent).toEqual({
      cards: [
        {
          id: IDS.docs,
          number: 3,
          title: "Write the docs",
          board: "Launch plan",
          boardId: IDS.board,
          column: "To do",
          category: "not_started",
          description: "Say how to sign in.",
        },
      ],
      more: false,
    });
    const query = new URLSearchParams(api.requests.at(-1)?.query);
    expect([query.get("q"), query.get("limit")]).toEqual(["sign in", "6"]);
  });

  it("get_card takes a card's number", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({ name: "get_card", arguments: { cardId: "#5" } });
    const missing = await client.callTool({ name: "get_card", arguments: { cardId: "#99" } });
    const nonsense = await client.callTool({ name: "get_card", arguments: { cardId: "the beta" } });

    expect(result.structuredContent).toMatchObject({ id: IDS.beta, title: "Beta" });
    expect(missing).toMatchObject({ isError: true });
    expect(nonsense).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("Give a card's number as #12, or its id.") }],
    });
  });

  it("get_card explains a card through its board", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({ name: "get_card", arguments: { cardId: IDS.beta } });

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      title: "Beta",
      waitingOn: "Build the API or Write the docs",
      unlockCondition: { type: "any" },
    });
  });
});
