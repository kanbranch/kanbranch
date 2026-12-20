import { describe, expect, it } from "vitest";
import { PROBLEM_TYPES, problemTypeOf } from "./problem-types";

describe("problemTypeOf", () => {
  it("finds a problem type by the last part of its path", () => {
    expect(problemTypeOf("card-locked")).toBe(PROBLEM_TYPES.cardLocked);
  });

  it("finds nothing for other paths", () => {
    expect(problemTypeOf("card")).toBeUndefined();
    expect(problemTypeOf("../card-locked")).toBeUndefined();
  });
});
