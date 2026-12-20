import type { Card, UnlockCondition } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { IDS } from "./fixture";
import { cardOf, type FakeApi, fakeApi, json, problem, useMcpClients } from "./testing";

const NEW_CARD = "01900000-0000-7000-8000-00000000000b";
const NEW_TAG = "01900000-0000-7000-8000-000000000020";

function noContent(): Response {
  return new Response(null, { status: 204 });
}

describe("write tools", () => {
  const connect = useMcpClients();

  it("create_card places a new card and answers with it", async () => {
    const api = fakeApi().on(`POST /api/v1/boards/${IDS.board}/cards`, () => {
      const created: Card = {
        ...cardOf(api.board, IDS.docs),
        id: NEW_CARD,
        title: "Ship it",
        description: "",
        unlockCondition: null,
        locked: false,
      };
      api.board.cards.push(created);
      return json(created, 201);
    });
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "create_card",
      arguments: {
        boardId: IDS.board,
        columnId: IDS.todo,
        title: "  Ship it ",
        beforeCardId: IDS.launch,
      },
    });

    expect(api.requests[0]).toMatchObject({
      method: "POST",
      body: { title: "Ship it", columnId: IDS.todo, beforeId: IDS.launch },
    });
    expect(result.structuredContent).toMatchObject({
      id: NEW_CARD,
      title: "Ship it",
      column: { name: "To do", category: "not_started" },
      locked: false,
      prerequisites: [],
    });
  });

  it("update_card changes only the fields given", async () => {
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.docs}`, () => {
      const card = cardOf(api.board, IDS.docs);
      card.title = "Write the guide";
      return json(card);
    });
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: IDS.docs, title: "Write the guide" },
    });

    expect(api.requests[0]?.body).toEqual({ title: "Write the guide" });
    expect(result.structuredContent).toMatchObject({ title: "Write the guide" });
  });

  it("edit_card replaces passages of the description and saves the result", async () => {
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.design}`, (body) => {
      const card = cardOf(api.board, IDS.design);
      card.description = (body as { description: string }).description;
      return json(card);
    });
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "edit_card",
      arguments: {
        cardId: "#1",
        edits: [
          { oldText: "About", newText: "All about" },
          { oldText: "Design.", newText: "the **design**." },
        ],
      },
    });

    expect(api.requests.filter((request) => request.method === "PATCH")).toMatchObject([
      { body: { description: "All about the **design**." } },
    ]);
    expect(result.structuredContent).toMatchObject({ id: IDS.design, title: "Design" });
    expect(result.structuredContent).not.toHaveProperty("description");
  });

  it("edit_card saves with the revision it read, and again on a change saved meanwhile", async () => {
    let attempts = 0;
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.design}`, (body) => {
      const card = cardOf(api.board, IDS.design);
      attempts += 1;
      if (attempts === 1) {
        card.description = "About Design. Theirs.";
        card.revision = "revision-theirs";
        return problem({ status: 412, type: "/problems/card-changed", revision: card.revision });
      }
      card.description = (body as { description: string }).description;
      return json(card);
    });
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "edit_card",
      arguments: { cardId: "#1", edits: [{ oldText: "Design.", newText: "the **design**." }] },
    });

    expect(result.isError).toBeFalsy();
    expect(api.requests.filter((request) => request.method === "PATCH")).toMatchObject([
      { ifMatch: '"revision-1"', body: { description: "About the **design**." } },
      { ifMatch: '"revision-theirs"', body: { description: "About the **design**. Theirs." } },
    ]);
  });

  it("update_card saves nothing over a change made since its revision", async () => {
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.design}`, () =>
      problem({ status: 412, type: "/problems/card-changed", revision: "revision-theirs" }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: "#1", description: "Mine.", revision: "revision-1" },
    });

    expect(api.requests.filter((request) => request.method === "PATCH")).toMatchObject([
      { ifMatch: '"revision-1"' },
    ]);
    expect(result).toMatchObject({
      isError: true,
      content: [{ text: expect.stringMatching(/^#1 Design changed since you read it/) }],
    });
  });

  it("edit_card saves nothing when an old text isn't there once", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "edit_card",
      arguments: {
        cardId: IDS.design,
        edits: [
          { oldText: "About", newText: "All about" },
          { oldText: "Launch", newText: "Ship" },
        ],
      },
    });

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("Edit 2's old text is not in the description") }],
    });
    expect(api.requests.map((request) => request.method)).not.toContain("PATCH");
  });

  it("create_card and update_card take levels by name, or null for none", async () => {
    const api: FakeApi = fakeApi()
      .on(`POST /api/v1/boards/${IDS.board}/cards`, () => json(cardOf(api.board, IDS.docs), 201))
      .on(`PATCH /api/v1/cards/${IDS.docs}`, () => json(cardOf(api.board, IDS.docs)));
    const client = await connect(api.send);

    await client.callTool({
      name: "create_card",
      arguments: { boardId: IDS.board, columnId: IDS.todo, title: "Rated", priority: "high" },
    });
    await client.callTool({
      name: "update_card",
      arguments: { cardId: "#3", priority: null, complexity: " L " },
    });

    expect(api.requests.filter(({ method }) => method !== "GET")).toMatchObject([
      { method: "POST", body: { title: "Rated", priorityId: IDS.high } },
      { method: "PATCH", body: { priorityId: null, complexityId: IDS.large } },
    ]);
  });

  it("create_card and update_card take tags by name, making the ones the workspace lacks", async () => {
    const api: FakeApi = fakeApi()
      .on(`POST /api/v1/workspaces/${IDS.workspace}/tags`, (body) => {
        const tag = {
          id: NEW_TAG,
          name: (body as { name: string }).name,
          color: "orange" as const,
        };
        api.board.tags.push(tag);
        return json(tag, 201);
      })
      .on(`POST /api/v1/boards/${IDS.board}/cards`, () => json(cardOf(api.board, IDS.docs), 201))
      .on(`PATCH /api/v1/cards/${IDS.docs}`, (body) =>
        json(Object.assign(cardOf(api.board, IDS.docs), body)),
      );
    const client = await connect(api.send);

    await client.callTool({
      name: "create_card",
      arguments: {
        boardId: IDS.board,
        columnId: IDS.todo,
        title: "Tagged",
        tags: ["BUG", " Docs ", "docs"],
      },
    });
    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: "#3", tags: ["ui", "docs"] },
    });

    expect(api.requests.filter(({ method }) => method !== "GET")).toMatchObject([
      { method: "POST", body: { name: "Docs" } },
      { method: "POST", body: { title: "Tagged", tagIds: [IDS.bug, NEW_TAG] } },
      { method: "PATCH", body: { tagIds: [IDS.ui, NEW_TAG] } },
    ]);
    expect(result.structuredContent).toMatchObject({ tags: ["UI", "Docs"] });
  });

  it("refuses tag names the API would", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: IDS.docs, tags: ["a,b"] },
    });

    expect(result).toMatchObject({ isError: true });
    expect(JSON.stringify(result.content)).toContain("Tag names can't hold commas.");
    expect(api.requests).toEqual([]);
  });

  it("refuses a level the board doesn't have, naming those it has", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: IDS.docs, priority: "Urgent" },
    });

    expect(result).toMatchObject({
      isError: true,
      content: [
        {
          text: '"Urgent" is not a priority level of the board. Its levels, lowest first: Low, High.',
        },
      ],
    });
    expect(api.requests.map(({ method }) => method)).not.toContain("PATCH");
  });

  it("lists the fields the API rejected", async () => {
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.docs}`, () =>
      problem({
        status: 400,
        detail: "Invalid request body.",
        issues: [{ path: "", message: "Provide at least one field to change." }],
      }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({ name: "update_card", arguments: { cardId: IDS.docs } });

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Invalid request body. Provide at least one field to change." }],
    });
  });

  it("names the cards a rejected field's message gives ids of", async () => {
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.launch}`, () =>
      problem({
        status: 400,
        detail: "Invalid request body.",
        issues: [
          {
            path: "unlockCondition",
            message: `Only this card's prerequisites can be used; these are not: ${IDS.docs}.`,
          },
        ],
      }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "update_card",
      arguments: { cardId: IDS.launch, unlockCondition: { type: "cardDone", card: IDS.docs } },
    });

    expect(result).toMatchObject({
      isError: true,
      content: [
        {
          text: "Invalid request body. unlockCondition: Only this card's prerequisites can be used; these are not: #3 Write the docs.",
        },
      ],
    });
  });

  it("move_card explains, by title, why a block board refused a locked card", async () => {
    const api = fakeApi().on(`POST /api/v1/cards/${IDS.launch}/move`, () =>
      problem({
        type: "/problems/card-locked",
        status: 409,
        detail: `Card ${IDS.launch} is locked until its unlock rule is met.`,
      }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "move_card",
      arguments: { cardId: IDS.launch, columnId: IDS.doing },
    });

    expect(api.requests[0]?.body).toEqual({ columnId: IDS.doing });
    expect(result).toMatchObject({
      isError: true,
      content: [
        {
          text: "Launch is locked: it waits on Build the API and Write the docs. This board blocks moving locked cards to a later category, so finish those first, or move it within its category.",
        },
      ],
    });
  });

  it("move_card moves a locked card on a warn board, with the warning in words", async () => {
    const api = fakeApi().on(`POST /api/v1/cards/${IDS.launch}/move`, () => {
      const card = cardOf(api.board, IDS.launch);
      card.columnId = IDS.doing;
      return json({
        ...card,
        warnings: [{ code: "movedWhileLocked", message: `Card ${IDS.launch} is locked.` }],
      });
    });
    api.board.lockPolicy = "warn";
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "move_card",
      arguments: { cardId: IDS.launch, columnId: IDS.doing, beforeCardId: IDS.api },
    });

    expect(api.requests[0]?.body).toEqual({ columnId: IDS.doing, beforeId: IDS.api });
    expect(result.structuredContent).toMatchObject({
      title: "Launch",
      column: { name: "Doing", category: "active" },
      locked: true,
      warnings: [
        "Launch is still locked: it waits on Build the API and Write the docs. This board allows the move but warns about it.",
      ],
    });
  });

  it("delete_card deletes without reading the board", async () => {
    const api = fakeApi().on(`DELETE /api/v1/cards/${IDS.beta}`, noContent);
    const client = await connect(api.send);

    const result = await client.callTool({ name: "delete_card", arguments: { cardId: IDS.beta } });

    expect(result.structuredContent).toEqual({ deletedCardId: IDS.beta });
    expect(api.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      `DELETE /api/v1/cards/${IDS.beta}`,
    ]);
  });

  it("add_prerequisite and remove_prerequisite take cards by number", async () => {
    const link = `/api/v1/cards/${IDS.launch}/prerequisites/${IDS.design}`;
    const api = fakeApi()
      .on(`PUT ${link}`, () => {
        const dependency = { prerequisiteId: IDS.design, dependentId: IDS.launch };
        api.board.dependencies.push(dependency);
        return json(dependency, 201);
      })
      .on(`DELETE ${link}`, () => {
        api.board.dependencies.pop();
        return noContent();
      });
    const client = await connect(api.send);
    const edge = { cardId: "#4", prerequisiteId: "1" };

    const added = await client.callTool({ name: "add_prerequisite", arguments: edge });
    const removed = await client.callTool({ name: "remove_prerequisite", arguments: edge });

    expect(added.structuredContent).toMatchObject({
      prerequisites: [{ title: "Build the API" }, { title: "Write the docs" }, { title: "Design" }],
    });
    expect(removed.structuredContent).toMatchObject({
      prerequisites: [{ title: "Build the API" }, { title: "Write the docs" }],
    });
  });

  it("add_prerequisite explains a loop by card titles", async () => {
    const api = fakeApi()
      .on(`PUT /api/v1/cards/${IDS.design}/prerequisites/${IDS.launch}`, () =>
        problem({
          type: "/problems/dependency-cycle",
          status: 409,
          cycle: [IDS.launch, IDS.design, IDS.api, IDS.launch],
        }),
      )
      .on(`PUT /api/v1/cards/${IDS.docs}/prerequisites/${IDS.docs}`, () =>
        problem({ type: "/problems/dependency-cycle", status: 409, cycle: [IDS.docs, IDS.docs] }),
      );
    const client = await connect(api.send);

    const loop = await client.callTool({
      name: "add_prerequisite",
      arguments: { cardId: IDS.design, prerequisiteId: IDS.launch },
    });
    const itself = await client.callTool({
      name: "add_prerequisite",
      arguments: { cardId: IDS.docs, prerequisiteId: IDS.docs },
    });

    expect(loop).toMatchObject({
      isError: true,
      content: [
        {
          text: "That would close a loop, each card required by the next: Launch -> Design -> Build the API -> Launch. Prerequisites can't form loops.",
        },
      ],
    });
    expect(itself).toMatchObject({
      isError: true,
      content: [{ text: "Write the docs can't require itself." }],
    });
  });

  it("set_unlock_rule sends the rule with card ids, or null for the default", async () => {
    const rule: UnlockCondition = {
      type: "atLeast",
      count: 1,
      conditions: [
        { type: "cardDone", card: IDS.api },
        { type: "cardDone", card: IDS.docs },
      ],
    };
    const api = fakeApi().on(`PATCH /api/v1/cards/${IDS.launch}`, () => {
      const card = cardOf(api.board, IDS.launch);
      card.unlockCondition = rule;
      return json(card);
    });
    const client = await connect(api.send);

    const custom = await client.callTool({
      name: "set_unlock_rule",
      arguments: {
        cardId: "#4",
        rule: {
          ...rule,
          conditions: [
            { type: "cardDone", card: "#2" },
            { type: "cardDone", card: IDS.docs },
          ],
        },
      },
    });
    await client.callTool({
      name: "set_unlock_rule",
      arguments: { cardId: IDS.launch, rule: null },
    });

    expect(custom.structuredContent).toMatchObject({ unlockCondition: rule });
    expect(api.requests.filter((request) => request.method === "PATCH")).toMatchObject([
      { body: { unlockCondition: rule } },
      { body: { unlockCondition: null } },
    ]);
  });

  it("set_unlock_rule refuses rules that can never be met before calling the API", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "set_unlock_rule",
      arguments: {
        cardId: IDS.launch,
        rule: { type: "atLeast", count: 3, conditions: [{ type: "cardDone", card: IDS.api }] },
      },
    });

    expect(result.isError).toBe(true);
    expect(api.requests).toEqual([]);
  });
});
