import { describe, expect, it } from "vitest";
import { z } from "zod";
import { leanJsonSchema, listed, listedBriefly } from "./listed-schema";

describe("listed", () => {
  const schema = z.object({ count: z.int().min(1), total: z.int(), name: z.string().max(5) });

  it("lists a schema without its dialect and the safe integers' bounds", () => {
    const json = listed(schema)["~standard"].jsonSchema.input({ target: "draft-2020-12" });

    expect(json).not.toHaveProperty("$schema");
    expect(json.properties).toEqual({
      count: { type: "integer", minimum: 1 },
      total: { type: "integer" },
      name: { type: "string", maxLength: 5 },
    });
    expect(json.required).toEqual(["count", "total", "name"]);
  });

  it("validates as the schema does", () => {
    const lean = listed(schema);

    expect(lean.safeParse({ count: 0, total: 1, name: "ok" }).success).toBe(false);
    expect(lean.parse({ count: 1, total: 1, name: "ok" })).toEqual({
      count: 1,
      total: 1,
      name: "ok",
    });
    expect(lean["~standard"].validate({ count: 1, total: 1, name: "too long" })).toMatchObject({
      issues: [expect.objectContaining({ path: ["name"] })],
    });
  });
});

describe("listedBriefly", () => {
  it("lists a schema without its descriptions, but with a property of that name", () => {
    const schema = z.object({
      description: z.string().describe("What it is."),
      cards: z.array(z.object({ id: z.string().describe("Its id.") })).describe("In order."),
    });

    const json = listedBriefly(schema)["~standard"].jsonSchema.output({ target: "draft-2020-12" });

    expect(json.properties).toMatchObject({
      description: { type: "string" },
      cards: { type: "array", items: { properties: { id: { type: "string" } } } },
    });
    expect(JSON.stringify(json)).not.toMatch(/What it is|Its id|In order/);
  });
});

describe("leanJsonSchema", () => {
  it("keeps bounds narrower than the safe integers', in nested schemas too", () => {
    expect(
      leanJsonSchema({
        anyOf: [
          { type: "integer", minimum: Number.MIN_SAFE_INTEGER, maximum: 10 },
          { type: "array", items: { type: "integer", maximum: Number.MAX_SAFE_INTEGER } },
        ],
      }),
    ).toEqual({
      anyOf: [
        { type: "integer", maximum: 10 },
        { type: "array", items: { type: "integer" } },
      ],
    });
  });
});
