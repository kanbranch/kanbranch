import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { choose } from "@/testing";
import { ShortcutsSettings } from "./shortcuts-settings";
import { useShortcut } from "./use-shortcut";

function binding(section: string, label: string): HTMLElement {
  const region = screen.getByRole("region", { name: section });
  return within(region).getByRole("button", { name: new RegExp(`^${label}: `) });
}

function PageWithUndo({ onUndo }: { onUndo: () => void }) {
  useShortcut("undo", onUndo);
  return <ShortcutsSettings />;
}

afterEach(() => localStorage.clear());

describe("ShortcutsSettings", () => {
  it("takes the next key pressed, which works at once in place of the one before", () => {
    const onUndo = vi.fn();
    render(<PageWithUndo onUndo={onUndo} />);

    fireEvent.click(binding("Boards", "Undo"));
    expect(binding("Boards", "Undo").textContent).toBe("Press the keys...");
    fireEvent.keyDown(binding("Boards", "Undo"), { key: "u", altKey: true });
    expect(binding("Boards", "Undo").textContent).toBe("Alt+U");
    expect(onUndo).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(onUndo).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "u", altKey: true });
    expect(onUndo).toHaveBeenCalledOnce();
  });

  it("says which action loses its key, and resets", () => {
    render(<ShortcutsSettings />);

    fireEvent.click(binding("Tree", "Fit the tree in view"));
    fireEvent.keyDown(binding("Tree", "Fit the tree in view"), { key: "s" });
    expect(screen.getByText('Already set for "Select mode", which has no key now.')).toBeDefined();
    expect(binding("Tree", "Select mode").textContent).toBe("Not set");

    fireEvent.click(screen.getByRole("button", { name: "Reset Select mode" }));
    expect(binding("Tree", "Select mode").textContent).toBe("S");
    expect(binding("Tree", "Fit the tree in view").textContent).toBe("Not set");
  });

  it("keeps the key on Escape, and refuses those that move around the app", () => {
    render(<ShortcutsSettings />);

    fireEvent.click(binding("Boards", "Redo"));
    fireEvent.keyDown(binding("Boards", "Redo"), { key: "Enter" });
    expect(screen.getByText(/^Enter moves around/)).toBeDefined();
    fireEvent.keyDown(binding("Boards", "Redo"), { key: "Escape" });
    expect(binding("Boards", "Redo").textContent).toBe("Ctrl+Y");
  });

  it("scrolls by a key held with the wheel, warning when it was set elsewhere in the mode", () => {
    render(<ShortcutsSettings />);
    const vertical = () => binding("Tree in select mode", "Vertical scroll modifier");
    const horizontal = () => binding("Tree in select mode", "Horizontal scroll modifier");
    expect(vertical().textContent).toBe("Alt");

    fireEvent.click(vertical());
    fireEvent.keyDown(vertical(), { key: "Control", ctrlKey: true });
    expect(screen.getByText("Ctrl and the wheel always zoom.")).toBeDefined();
    fireEvent.keyDown(vertical(), { key: "Shift", shiftKey: true });
    expect(vertical().textContent).toBe("Shift");
    expect(horizontal().textContent).toBe("Not set");
    expect(
      screen.getByText('Already set for "Horizontal scroll modifier", which has no key now.'),
    ).toBeDefined();
    expect(binding("Tree in drag mode", "Horizontal scroll modifier").textContent).toBe("Shift");

    fireEvent.click(horizontal());
    fireEvent.keyDown(horizontal(), { key: "f" });
    expect(horizontal().textContent).toBe("F");
    expect(binding("Tree", "Fit the tree in view").textContent).toBe("Not set");
  });

  it("offers a key for what the wheel doesn't do by itself", async () => {
    render(<ShortcutsSettings />);
    const inSelectMode = within(screen.getByRole("region", { name: "Tree in select mode" }));
    expect(inSelectMode.queryByRole("button", { name: /^Zoom modifier/ })).toBeNull();

    await choose(inSelectMode.getByRole("combobox"), "Scroll up and down");
    expect(binding("Tree in select mode", "Zoom modifier").textContent).toBe("Alt");
    expect(inSelectMode.queryByRole("button", { name: /^Vertical scroll/ })).toBeNull();
    expect(inSelectMode.queryByRole("button", { name: "Reset Zoom modifier" })).toBeNull();
  });

  it("drags the kanban by a mouse button other than the left one", () => {
    render(<ShortcutsSettings />);
    const drag = () => binding("Kanban", "Drag the board");
    expect(drag().textContent).toBe("Right button");

    fireEvent.click(drag());
    fireEvent.keyDown(drag(), { key: "x" });
    expect(screen.getByText("Choose a mouse button.")).toBeDefined();
    fireEvent.pointerDown(drag(), { button: 0 });
    expect(screen.getByText("The left button moves cards.")).toBeDefined();
    fireEvent.pointerDown(drag(), { button: 1 });
    expect(drag().textContent).toBe("Middle button");
  });

  it("drags the tree by a mouse button, for one mode alone", () => {
    render(<ShortcutsSettings />);

    fireEvent.click(binding("Tree in select mode", "Drag the tree"));
    fireEvent.pointerDown(binding("Tree in select mode", "Drag the tree"), { button: 1 });
    expect(binding("Tree in select mode", "Drag the tree").textContent).toBe("Middle button");
    expect(binding("Tree in drag mode", "Drag the tree").textContent).toBe("Left button");
  });
});
