import { describe, expect, it } from "vitest";
import { connectApi } from "./api";
import { CardRefs, cardNumberIn, cardRefInput } from "./card-refs";
import { IDS } from "./fixture";
import { API_URL, type FakeApi, fakeApi, json, problem, TOKEN } from "./testing";

function cardRefsOver(api: FakeApi): CardRefs {
  return new CardRefs(connectApi({ apiUrl: API_URL, token: TOKEN }, api.send));
}

describe("cardNumberIn", () => {
  it("reads a number with or without #", () => {
    expect(cardNumberIn("#12")).toBe(12);
    expect(cardNumberIn("12")).toBe(12);
    expect(cardNumberIn(" #3 ")).toBe(3);
  });

  it("finds no number in ids and other text", () => {
    expect(cardNumberIn(IDS.design)).toBeUndefined();
    expect(cardNumberIn("0")).toBeUndefined();
    expect(cardNumberIn("#x")).toBeUndefined();
    expect(cardNumberIn("#1.5")).toBeUndefined();
  });
});

describe("cardRefInput", () => {
  const input = cardRefInput("The card.");

  it("takes numbers and ids", () => {
    expect(input.parse(" #3")).toBe("#3");
    expect(input.parse("3")).toBe("3");
    expect(input.parse(IDS.design)).toBe(IDS.design);
  });

  it("refuses anything else", () => {
    expect(input.safeParse("the design").success).toBe(false);
    expect(input.safeParse("").success).toBe(false);
  });
});

describe("CardRefs", () => {
  it("gives ids back without asking the API", async () => {
    const api = fakeApi();

    expect(await cardRefsOver(api).idOf(IDS.design)).toBe(IDS.design);
    expect(api.requests).toEqual([]);
  });

  it("looks numbers up in the workspace, which it asks for once", async () => {
    const api = fakeApi();
    const cards = cardRefsOver(api);

    expect(await cards.idOf("#1")).toBe(IDS.design);
    expect(await cards.idOf("5")).toBe(IDS.beta);
    expect(api.requests.map(({ path }) => path)).toEqual([
      "/api/v1/workspaces",
      `/api/v1/workspaces/${IDS.workspace}/cards/1`,
      `/api/v1/workspaces/${IDS.workspace}/cards/5`,
    ]);
  });

  it("refuses numbers when the caller can use several workspaces", async () => {
    const api = fakeApi().on("GET /api/v1/workspaces", () =>
      json({ items: [{ id: IDS.workspace }, { id: IDS.board }] }),
    );

    await expect(cardRefsOver(api).idOf("#1")).rejects.toThrow(
      "Card numbers and searches count per workspace, and you can use 2 workspaces: give cards by id instead.",
    );
  });

  it("passes on the API's answer for a number no card has", async () => {
    const api = fakeApi().on(`GET /api/v1/workspaces/${IDS.workspace}/cards/99`, () =>
      problem({ status: 404, detail: "Card #99 does not exist." }),
    );

    await expect(cardRefsOver(api).idOf("#99")).rejects.toThrow("Card #99 does not exist.");
  });

  it("gives every card a rule names by id", async () => {
    const cards = cardRefsOver(fakeApi());

    const rule = await cards.ruleWithIds({
      type: "any",
      conditions: [
        { type: "cardDone", card: "#1" },
        {
          type: "atLeast",
          count: 1,
          conditions: [
            { type: "cardDone", card: "2" },
            { type: "cardDone", card: IDS.docs },
          ],
        },
      ],
    });

    expect(rule).toEqual({
      type: "any",
      conditions: [
        { type: "cardDone", card: IDS.design },
        {
          type: "atLeast",
          count: 1,
          conditions: [
            { type: "cardDone", card: IDS.api },
            { type: "cardDone", card: IDS.docs },
          ],
        },
      ],
    });
  });
});
