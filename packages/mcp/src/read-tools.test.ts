import { describe, expect, it } from "vitest";
import { IDS } from "./fixture";
import { fakeApi, useMcpClients } from "./testing";

describe("read tools", () => {
  const connect = useMcpClients();

  it("list_boards lists boards by workspace, with the agent's role", async () => {
    const client = await connect(fakeApi().send);

    const result = await client.callTool({ name: "list_boards", arguments: {} });

    expect(result.structuredContent).toEqual({
      workspaces: [
        {
          id: IDS.workspace,
          name: "Acme",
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
