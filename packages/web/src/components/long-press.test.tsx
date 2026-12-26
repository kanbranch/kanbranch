import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LONG_PRESS_MS, menuOnLongPress } from "./long-press";

const TOUCH = { pointerType: "touch", isPrimary: true, clientX: 50, clientY: 60 };

describe("menuOnLongPress", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function renderArea() {
    const onContextMenu = vi.fn((event: React.MouseEvent) => event.preventDefault());
    const onPointerMove = vi.fn();
    render(
      <div
        role="application"
        onPointerDownCapture={menuOnLongPress}
        onPointerMove={onPointerMove}
        onContextMenu={onContextMenu}
      />,
    );
    return { area: screen.getByRole("application"), onContextMenu, onPointerMove };
  }

  it("opens the menu under a finger that rests, which then does nothing else", () => {
    const { area, onContextMenu, onPointerMove } = renderArea();
    fireEvent.pointerDown(area, TOUCH);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onContextMenu).toHaveBeenCalledWith(
      expect.objectContaining({ clientX: 50, clientY: 60 }),
    );

    fireEvent.pointerMove(area, { ...TOUCH, clientX: 90 });
    expect(onPointerMove).not.toHaveBeenCalled();
    // Prevented, so no click follows.
    expect(fireEvent.touchEnd(area)).toBe(false);
    fireEvent.pointerMove(area, { ...TOUCH, clientX: 90 });
    expect(onPointerMove).toHaveBeenCalledOnce();
  });

  it.each([
    ["a drag", (area: HTMLElement) => fireEvent.pointerMove(area, { ...TOUCH, clientX: 70 })],
    ["a tap", (area: HTMLElement) => fireEvent.pointerUp(area, TOUCH)],
    ["a pinch", (area: HTMLElement) => fireEvent.pointerDown(area, { ...TOUCH, isPrimary: false })],
  ])("leaves %s alone", (_name, act) => {
    const { area, onContextMenu } = renderArea();
    fireEvent.pointerDown(area, TOUCH);
    act(area);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onContextMenu).not.toHaveBeenCalled();
  });

  it("leaves the mouse alone", () => {
    const { area, onContextMenu } = renderArea();
    fireEvent.pointerDown(area, { ...TOUCH, pointerType: "mouse" });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onContextMenu).not.toHaveBeenCalled();
  });
});
