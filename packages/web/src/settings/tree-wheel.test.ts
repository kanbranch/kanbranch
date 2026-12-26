import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { chooseWheelAction, useTreeWheel } from "./tree-wheel";

afterEach(() => localStorage.clear());

describe("chooseWheelAction", () => {
  it("gives the key of what the wheel does now to what it did before, in that mode alone", () => {
    const select = renderHook(() => useTreeWheel("select"));
    const drag = renderHook(() => useTreeWheel("drag"));
    const byDefault = { alone: "zoom", keys: { zoom: null, vertical: "alt", horizontal: "shift" } };
    expect(select.result.current).toEqual(byDefault);

    act(() => chooseWheelAction("select", "vertical"));
    expect(select.result.current).toEqual({
      alone: "vertical",
      keys: { zoom: "alt", vertical: null, horizontal: "shift" },
    });
    expect(drag.result.current).toEqual(byDefault);

    act(() => chooseWheelAction("select", "zoom"));
    expect(select.result.current).toEqual(byDefault);
    expect(localStorage).toHaveLength(0);
  });
});
