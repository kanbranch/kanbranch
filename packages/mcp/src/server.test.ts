import { describe, expect, it } from "vitest";
import { API_URL, fakeApi, problem, TOKEN, useMcpClients } from "./testing";

describe("KanBranch MCP server", () => {
  const connect = useMcpClients();

  it("lists read tools, then write tools, each with an output schema", async () => {
    const client = await connect(fakeApi().send);

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual([
      "list_boards",
      "get_board",
      "list_ready_cards",
      "find_cards",
      "wait_for_change",
      "get_board_history",
      "get_card",
      "create_card",
      "update_card",
      "edit_card",
      "move_card",
      "delete_card",
      "restore_card",
      "add_prerequisite",
      "remove_prerequisite",
      "set_unlock_rule",
      "update_tag",
      "delete_tag",
      "create_board",
    ]);
    const readOnly = tools.filter((tool) => tool.annotations?.readOnlyHint === true);
    expect(readOnly.map((tool) => tool.name)).toEqual(tools.slice(0, 7).map((tool) => tool.name));
    const destructive = tools.filter((tool) => tool.annotations?.destructiveHint === true);
    expect(destructive.map((tool) => tool.name)).toEqual([
      "update_card",
      "edit_card",
      "delete_card",
      "remove_prerequisite",
      "set_unlock_rule",
      "update_tag",
      "delete_tag",
    ]);
    for (const tool of tools) {
      expect(tool.outputSchema, tool.name).toBeDefined();
    }
    expect(JSON.stringify(tools).length).toBeLessThan(40_000);
  });

  it("tells agents how to use the tools", async () => {
    const client = await connect(fakeApi().send);

    expect(client.getInstructions()).toContain("list_boards");
    expect(client.getInstructions()).toContain("move_card");
  });

  it("calls the API with the agent's token and answers with JSON text too", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({ name: "list_boards", arguments: {} });

    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify(result.structuredContent) },
    ]);
    expect(api.requests.map((request) => request.authorization)).toEqual([
      `Bearer ${TOKEN}`,
      `Bearer ${TOKEN}`,
    ]);
  });

  it("reports API problems and unreachable servers as tool errors", async () => {
    const missingId = "01900000-0000-7000-8000-0000000000ff";
    const api = fakeApi().on(`GET /api/v1/boards/${missingId}`, () =>
      problem({ status: 404, detail: `Board ${missingId} does not exist.` }),
    );
    const missing = await (await connect(api.send)).callTool({
      name: "get_board",
      arguments: { boardId: missingId },
    });
    expect(missing).toMatchObject({
      isError: true,
      content: [{ type: "text", text: `Board ${missingId} does not exist.` }],
    });

    const offline = await connect(() => Promise.reject(new TypeError("fetch failed")));
    const unreachable = await offline.callTool({ name: "list_boards", arguments: {} });
    expect(unreachable).toMatchObject({
      isError: true,
      content: [{ type: "text", text: `Could not reach KanBranch at ${API_URL}: fetch failed` }],
    });
  });

  it("refuses ids that are not UUIDs before calling the API", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const read = await client.callTool({ name: "get_board", arguments: { boardId: "launch" } });
    const write = await client.callTool({
      name: "move_card",
      arguments: { cardId: "launch", columnId: "done" },
    });

    expect(read.isError).toBe(true);
    expect(write.isError).toBe(true);
    expect(api.requests).toEqual([]);
  });
});
