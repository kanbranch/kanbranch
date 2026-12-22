import { describe, expect, it } from "vitest";
import {
  cardFieldEdits,
  changesAnything,
  setChange,
  valueChange,
  withoutUnchanged,
} from "./history";

const card = {
  title: "Write the spec",
  description: "Two pages.",
  unlockCondition: null,
  priorityId: "low",
  complexityId: null,
};
const levelNames = new Map([
  ["low", "Low"],
  ["high", "High"],
]);

describe("valueChange", () => {
  it("is undefined for the same value, and from and to otherwise", () => {
    expect(valueChange("a", "a")).toBeUndefined();
    expect(valueChange("a", "b")).toEqual({ from: "a", to: "b" });
    expect(valueChange([1], [1], (a, b) => a[0] === b[0])).toBeUndefined();
  });
});

describe("setChange", () => {
  it("names what was added and removed, leaving out ids it doesn't know", () => {
    const names = new Map([
      ["a", "Alpha"],
      ["b", "Beta"],
      ["c", "Gamma"],
    ]);
    const nameOf = (id: string) => names.get(id);

    expect(setChange(["a", "b"], ["b", "a"], nameOf)).toBeUndefined();
    expect(setChange(["a", "b"], ["b", "c", "x"], nameOf)).toEqual({
      added: ["Gamma"],
      removed: ["Alpha"],
    });
  });
});

describe("cardFieldEdits", () => {
  it("is empty when nothing changed", () => {
    expect(cardFieldEdits(card, { ...card }, levelNames)).toEqual({});
  });

  it("keeps what changed, with levels by name", () => {
    const rule = { type: "all", conditions: [] } as const;
    const after = {
      ...card,
      title: "Write the specs",
      unlockCondition: rule,
      priorityId: "high",
      complexityId: null,
    };

    expect(cardFieldEdits(card, after, levelNames)).toEqual({
      title: { from: "Write the spec", to: "Write the specs" },
      unlockCondition: { from: null, to: rule },
      priority: { from: "Low", to: "High" },
    });
  });

  it("compares rules by their content", () => {
    const rule = () => ({ type: "all", conditions: [] }) as const;

    expect(
      cardFieldEdits(
        { ...card, unlockCondition: rule() },
        { ...card, unlockCondition: rule() },
        levelNames,
      ),
    ).toEqual({});
  });
});

describe("withoutUnchanged and changesAnything", () => {
  it("drop the parts left undefined, and tell whether any is left", () => {
    const changes = withoutUnchanged({
      name: undefined,
      lockPolicy: { from: "block", to: "warn" },
    });

    expect(changes).toEqual({ lockPolicy: { from: "block", to: "warn" } });
    expect(changesAnything(changes)).toBe(true);
    expect(changesAnything(withoutUnchanged({ name: undefined }))).toBe(false);
  });
});
