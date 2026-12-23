import type { RestoredCard } from "@kanbranch/api-client";
import { describe, expect, it } from "vitest";
import { fixtureBoard, IDS } from "./fixture";
import { restoredCardView } from "./restored-card";
import { cardOf, fakeApi, json, problem, useMcpClients } from "./testing";

const GONE = "01900000-0000-7000-8000-0000000000ff";

function restored(lost: Partial<RestoredCard["lost"]> = {}): RestoredCard {
  return {
    ...cardOf(fixtureBoard(), IDS.docs),
    lost: {
      column: false,
      priority: false,
      complexity: false,
      tags: 0,
      prerequisiteIds: [],
      dependentIds: [],
      ...lost,
    },
  };
}

describe("restoredCardView", () => {
  it("has nothing to say when everything came back", () => {
    expect(restoredCardView(fixtureBoard(), restored())).toMatchObject({
      number: 3,
      column: { name: "To do" },
      notRestored: [],
    });
  });

  it("words what didn't, telling links that would loop from cards that are gone", () => {
    const { notRestored } = restoredCardView(
      fixtureBoard(),
      restored({
        column: true,
        priority: true,
        tags: 2,
        prerequisiteIds: [IDS.api, GONE],
        dependentIds: [IDS.beta],
      }),
    );

    expect(notRestored).toEqual([
      "Its column is gone, so it is in To do.",
      "Its priority level is gone.",
      "Tags it had that are gone: 2.",
      "It no longer requires #2 Build the API: that would close a loop now.",
      "Cards it required that are gone: 1.",
      "#5 Beta no longer requires it: that would close a loop now.",
    ]);
  });
});

describe("restore_card", () => {
  const connect = useMcpClients();
  const byNumber = `GET /api/v1/workspaces/${IDS.workspace}/deleted-cards/3`;

  it("finds a deleted card by its number and restores it", async () => {
    const api = fakeApi()
      .on(byNumber, () => json({ id: IDS.docs, number: 3 }))
      .on(`POST /api/v1/cards/${IDS.docs}/restore`, () => json(restored(), 201));
    const client = await connect(api.send);

    const result = await client.callTool({ name: "restore_card", arguments: { cardId: "#3" } });

    expect(result.structuredContent).toMatchObject({
      id: IDS.docs,
      title: "Write the docs",
      notRestored: [],
    });
  });

  it("says when no such deleted card is kept", async () => {
    const api = fakeApi().on(byNumber, () =>
      problem({ status: 404, detail: "Deleted card #3 does not exist." }),
    );
    const client = await connect(api.send);

    const result = await client.callTool({ name: "restore_card", arguments: { cardId: "3" } });

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Deleted card #3 does not exist." }],
    });
  });
});
