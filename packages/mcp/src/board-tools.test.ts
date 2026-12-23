import { describe, expect, it } from "vitest";
import { fixtureBoard, IDS } from "./fixture";
import { fakeApi, fixtureWorkspace, json, useMcpClients } from "./testing";

const CREATE_ROUTE = `POST /api/v1/workspaces/${IDS.workspace}/boards`;

describe("create_board", () => {
  const connect = useMcpClients();

  it("makes a board for an admin agent and answers with its columns", async () => {
    const api = fakeApi()
      .on("GET /api/v1/workspaces", () => json({ items: [{ ...fixtureWorkspace, role: "admin" }] }))
      .on(CREATE_ROUTE, () => json({ ...fixtureBoard(), cards: [], dependencies: [] }, 201));
    const client = await connect(api.send);

    const result = await client.callTool({
      name: "create_board",
      arguments: { name: " Launch plan ", lockPolicy: "block" },
    });

    expect(result.structuredContent).toEqual({
      id: IDS.board,
      name: "Launch plan",
      lockPolicy: "block",
      columns: [
        { id: IDS.todo, name: "To do", category: "not_started" },
        { id: IDS.doing, name: "Doing", category: "active" },
        { id: IDS.done, name: "Done", category: "done" },
      ],
    });
    expect(api.requests.at(-1)?.body).toEqual({ name: "Launch plan", lockPolicy: "block" });
  });

  it("refuses agents with the member role, saying whom to ask", async () => {
    const api = fakeApi();
    const client = await connect(api.send);

    const result = await client.callTool({ name: "create_board", arguments: { name: "Mine" } });

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: expect.stringContaining("yours in Acme is member") }],
    });
    expect(api.requests.map(({ method }) => method)).toEqual(["GET"]);
  });
});
