import { describe, expect, it } from "vitest";
import {
  bindingProblem,
  bindingsFromStorage,
  bindingText,
  DEFAULT_BINDINGS,
  defaultBindings,
  heldKeyOf,
  keyBindingOf,
  storedBindings,
  withBinding,
} from "./key-bindings";

function press(key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
  return new KeyboardEvent("keydown", { key, ...modifiers });
}

describe("keyBindingOf", () => {
  it("names keys with what is held, Ctrl and Cmd alike", () => {
    expect(keyBindingOf(press("z", { ctrlKey: true }))).toBe("mod+z");
    expect(keyBindingOf(press("z", { metaKey: true }))).toBe("mod+z");
    expect(keyBindingOf(press("Z", { ctrlKey: true, shiftKey: true }))).toBe("mod+shift+z");
    expect(keyBindingOf(press(" "))).toBe("space");
  });

  it("leaves Shift out where it is part of what the key types", () => {
    expect(keyBindingOf(press("+", { shiftKey: true }))).toBe("+");
    expect(keyBindingOf(press("Delete", { shiftKey: true }))).toBe("shift+delete");
  });

  it("waits for a key after a modifier", () => {
    expect(keyBindingOf(press("Control", { ctrlKey: true }))).toBeUndefined();
  });
});

describe("heldKeyOf", () => {
  it("takes a modifier alone", () => {
    expect(heldKeyOf(press("Shift", { shiftKey: true }))).toBe("shift");
    expect(heldKeyOf(press("Control", { ctrlKey: true }))).toBe("mod");
    expect(heldKeyOf(press("x"))).toBe("x");
  });
});

describe("bindingText", () => {
  it("words keys and mouse buttons", () => {
    expect(bindingText("mod+shift+z")).toBe("Ctrl+Shift+Z");
    expect(bindingText("mod++")).toBe("Ctrl++");
    expect(bindingText("right-button")).toBe("Right button");
    expect(bindingText("pageup")).toBe("Page Up");
  });
});

describe("defaultBindings", () => {
  it.each([true, false])("gives each action in a mode a key of its own (Mac: %s)", (mac) => {
    const keys = Object.entries(defaultBindings(mac))
      .filter(
        ([action, key]) =>
          key !== null && !action.endsWith("InDragMode") && action !== "panInKanban",
      )
      .map(([, key]) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("withBinding", () => {
  it("takes the key from the action that had it", () => {
    const { bindings, taken } = withBinding(DEFAULT_BINDINGS, "fitTree", "s");
    expect(taken).toBe("selectMode");
    expect(bindings).toMatchObject({ fitTree: "s", selectMode: null });
  });

  it("lets both modes drag the tree the same way", () => {
    const { bindings, taken } = withBinding(DEFAULT_BINDINGS, "panInDragMode", "right-button");
    expect(taken).toBeUndefined();
    expect(bindings.panInSelectMode).toBe("right-button");
  });
});

describe("bindingProblem", () => {
  it("keeps the keys that move around the app", () => {
    expect(bindingProblem("undo", "enter")).toMatch(/^Enter moves around/);
    expect(bindingProblem("undo", "space")).toMatch(/^Space/);
    expect(bindingProblem("undo", "mod+enter")).toBeUndefined();
  });

  it("drags the tree by one key or a button that does nothing else in the mode", () => {
    expect(bindingProblem("panInSelectMode", "space")).toBeUndefined();
    expect(bindingProblem("panInSelectMode", "mod+x")).toMatch(/one key/);
    expect(bindingProblem("panInSelectMode", "left-button")).toMatch(/selects cards/);
    expect(bindingProblem("panInDragMode", "left-button")).toBeUndefined();
  });
});

describe("panInKanban", () => {
  it("takes a mouse button other than the left one, which the tree may use too", () => {
    expect(bindingProblem("panInKanban", "left-button")).toMatch(/moves cards/);
    expect(bindingProblem("panInKanban", "x")).toMatch(/mouse button/);
    expect(bindingProblem("panInKanban", "middle-button")).toBeUndefined();

    const { bindings } = withBinding(DEFAULT_BINDINGS, "panInSelectMode", "middle-button");
    expect(withBinding(bindings, "panInKanban", "middle-button").taken).toBeUndefined();
  });
});

describe("stored bindings", () => {
  it("keeps only what changed, keys taken away included", () => {
    const { bindings } = withBinding(DEFAULT_BINDINGS, "fitTree", "s");
    const stored = storedBindings(bindings);
    expect(JSON.parse(stored)).toEqual({ fitTree: "s", selectMode: null });
    expect(bindingsFromStorage(stored)).toEqual(bindings);
  });

  it("goes back to the defaults for anything else", () => {
    for (const stored of [null, "nonsense", "3", '{"gone":"x","undo":4}']) {
      expect(bindingsFromStorage(stored)).toEqual(DEFAULT_BINDINGS);
    }
  });
});
