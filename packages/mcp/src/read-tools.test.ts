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

/** An event stream the test writes to, which tells when its reader leaves. */
function eventStream() {
  const encoder = new TextEncoder();
  const opened = Promise.withResolvers<void>();
  const cancelled = Promise.withResolvers<void>();
  let writer: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      writer = controller;
    },
    cancel: () => cancelled.resolve(),
  });
  return {
    answer: () => {
      opened.resolve();
      return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
    },
    write: (text: string) => writer?.enqueue(encoder.encode(text)),
    opened: opened.promise,
    cancelled: cancelled.promise,
  };
}

const EVENTS = `GET /api/v1/boards/${IDS.board}/events`;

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

  it("find_cards finds cards by tags, named whatever their case", async () => {
    const api = fakeApi().on(`GET /api/v1/workspaces/${IDS.workspace}/cards`, () =>
      json({ items: [] }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "find_cards",
      arguments: { tags: ["ui", "BUG"] },
    });

    expect(result.structuredContent).toEqual({ cards: [], more: false });
    const query = new URLSearchParams(api.requests.at(-1)?.query);
    expect(query.getAll("tagId")).toEqual([IDS.ui, IDS.bug]);
    expect(query.get("q")).toBe("");

    const unknown = await client.callTool({ name: "find_cards", arguments: { tags: ["docs"] } });
    expect(unknown.isError).toBe(true);
    expect(unknown.content).toEqual([
      { type: "text", text: `No tag is named "docs". The workspace's tags: bug, UI.` },
    ]);
    const nothing = await client.callTool({ name: "find_cards", arguments: { words: " " } });
    expect(nothing.isError).toBe(true);
  });

  it("wait_for_change answers once someone changes the board, and leaves its stream", async () => {
    const events = eventStream();
    const client = await connect(fakeApi().on(EVENTS, events.answer).send);

    const call = client.callTool({ name: "wait_for_change", arguments: { boardId: IDS.board } });
    await events.opened;
    events.write("retry: 2000\n\nevent: ping\ndata: \n\n");
    events.write(`event: change\ndata: {"boardId":"${IDS.board}"}\n\n`);

    expect((await call).structuredContent).toEqual({ changed: true });
    await events.cancelled;
  });

  it("wait_for_change answers no change when the wait runs out", async () => {
    const events = eventStream();
    const client = await connect(fakeApi().on(EVENTS, events.answer).send);

    const result = await client.callTool({
      name: "wait_for_change",
      arguments: { boardId: IDS.board, seconds: 1 },
    });

    expect(result.structuredContent).toEqual({ changed: false });
    await events.cancelled;
  });

  it("wait_for_change counts changes made since the board was read", async () => {
    const events = eventStream();
    const api = fakeApi().on(EVENTS, events.answer);
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "wait_for_change",
      arguments: { boardId: IDS.board, since: "2026-12-05T00:00:00.000Z" },
    });

    expect(result.structuredContent).toEqual({ changed: true });
    expect(api.requests.map(({ path }) => path)).toEqual([
      `/api/v1/boards/${IDS.board}/events`,
      `/api/v1/boards/${IDS.board}`,
    ]);
    await events.cancelled;
  });

  it("get_board_history words a page of changes and says whether older ones remain", async () => {
    const change = (id: string) => ({
      id,
      at: "2026-12-23T10:00:00.000Z",
      actor: { id: "ada", name: "Ada", kind: "person" },
      change: {
        kind: "cardMoved",
        card: { id: IDS.docs, number: 3, title: "Write the docs" },
        from: "To do",
        to: "Doing",
      },
      restorable: false,
    });
    const api = fakeApi().on(`GET /api/v1/boards/${IDS.board}/history`, () =>
      json({ items: [change("b"), change("a")] }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "get_board_history",
      arguments: { boardId: IDS.board, before: IDS.api, limit: 1 },
    });

    expect(result.structuredContent).toEqual({
      changes: [
        {
          id: "b",
          at: "2026-12-23T10:00:00.000Z",
          by: "Ada",
          change: "moved #3 Write the docs from To do to Doing",
        },
      ],
      more: true,
    });
    expect(api.requests.map(({ query }) => query)).toEqual([`?limit=2&before=${IDS.api}`]);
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
