import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentArea } from "./content-area";
import { FloatingWindow } from "./floating-window";

const WINDOW = { width: 400, height: 100 };
let content: DOMRect;
let screenWidth: number;
/** The callbacks of the `ResizeObserver`s observing something. */
let observing: Set<() => void>;

/** What a `ResizeObserver` calls back when anything changes size. */
function resized(): void {
  act(() => {
    for (const callback of observing) {
      callback();
    }
  });
}

function hole(): CSSStyleDeclaration | undefined {
  return document.querySelector<HTMLElement>("[data-slot=content-backdrop-hole]")?.style;
}

/** A page with a sidebar beside it, whose button opens a window. */
function App() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <ContentArea>
        <p>The page</p>
        <FloatingWindow title="Notes" icon={null} open={open} onOpenChange={setOpen}>
          <button type="button">Inside</button>
        </FloatingWindow>
      </ContentArea>
    </>
  );
}

function openWindow(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  return screen.getByRole("dialog", { name: "Notes" });
}

/** Drags the title bar by `x` and `y`, without letting go. */
function dragBar(x: number, y: number): HTMLElement {
  const title = screen.getByRole("heading", { name: "Notes" });
  fireEvent.pointerDown(title, { button: 0, pointerId: 1, clientX: 500, clientY: 20 });
  fireEvent.pointerMove(title, { pointerId: 1, clientX: 500 + x, clientY: 20 + y });
  return title;
}

describe("FloatingWindow", () => {
  // jsdom lays nothing out and captures no pointers.
  beforeEach(() => {
    content = new DOMRect(200, 40, 800, 560);
    screenWidth = 1000;
    vi.spyOn(document.documentElement, "clientWidth", "get").mockImplementation(() => screenWidth);
    vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(600);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return this.getAttribute("role") === "dialog"
        ? new DOMRect(0, 0, WINDOW.width, WINDOW.height)
        : content;
    });
    Element.prototype.setPointerCapture = vi.fn();
    observing = new Set();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly #callback: () => void;
        constructor(callback: () => void) {
          this.#callback = callback;
        }
        observe(): void {
          observing.add(this.#callback);
        }
        disconnect(): void {
          observing.delete(this.#callback);
        }
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens over the center of the content area, which it puts out of reach", () => {
    render(<App />);
    expect(screen.getByText("The page").closest("[inert]")).toBeNull();

    const window = openWindow();

    expect(window.style.transform).toBe("translate(400px, 40px)");
    expect(screen.getByText("The page").closest("[inert]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Open" }).closest("[inert]")).toBeNull();
  });

  it("moves with its bar, and no further than the edges of the screen", () => {
    render(<App />);
    const window = openWindow();

    const title = dragBar(-150, 80);
    expect(window.style.transform).toBe("translate(250px, 120px)");
    expect(window.hasAttribute("data-dragging")).toBe(true);

    fireEvent.pointerMove(title, { pointerId: 1, clientX: -900, clientY: 5000 });
    expect(window.style.transform).toBe("translate(0px, 500px)");

    fireEvent.pointerUp(title, { pointerId: 1 });
    expect(window.hasAttribute("data-dragging")).toBe(false);
    fireEvent.pointerMove(title, { pointerId: 1, clientX: 500, clientY: 20 });
    expect(window.style.transform).toBe("translate(0px, 500px)");
  });

  it("doesn't move by its close button", () => {
    render(<App />);
    const window = openWindow();
    const close = screen.getByRole("button", { name: "Close" });

    fireEvent.pointerDown(close, { button: 0, pointerId: 1, clientX: 780, clientY: 20 });
    fireEvent.pointerMove(close, { pointerId: 1, clientX: 600, clientY: 90 });

    expect(window.style.transform).toBe("translate(400px, 40px)");
  });

  it("stays on the screen when the browser gets smaller", () => {
    render(<App />);
    const window = openWindow();
    fireEvent.pointerUp(dragBar(200, 0), { pointerId: 1 });
    expect(window.style.transform).toBe("translate(600px, 40px)");

    screenWidth = 700;
    act(() => {
      globalThis.dispatchEvent(new Event("resize"));
    });

    expect(window.style.transform).toBe("translate(300px, 40px)");
  });

  it("stays over the content area while it changes size, until it is moved", () => {
    render(<App />);
    const window = openWindow();

    content = new DOMRect(48, 40, 952, 560);
    resized();
    expect(window.style.transform).toBe("translate(324px, 40px)");

    fireEvent.pointerUp(dragBar(-100, 0), { pointerId: 1 });
    content = new DOMRect(200, 40, 800, 560);
    resized();
    expect(window.style.transform).toBe("translate(224px, 40px)");
  });

  it("dims the content area around it, never under it, wherever it goes", () => {
    render(<App />);
    openWindow();
    expect(hole()).toMatchObject({ left: "200px", top: "0px", width: "400px", height: "100px" });

    fireEvent.pointerUp(dragBar(-150, 80), { pointerId: 1 });
    expect(hole()).toMatchObject({ left: "50px", top: "80px" });

    content = new DOMRect(48, 40, 952, 560);
    resized();
    expect(hole()).toMatchObject({ left: "202px", top: "80px" });

    content = new DOMRect(48, -260, 952, 860);
    act(() => {
      globalThis.dispatchEvent(new Event("scroll"));
    });
    expect(hole()).toMatchObject({ left: "202px", top: "380px" });
  });

  it("closes by its X or Escape only, and opens in its first place again", () => {
    render(<App />);
    openWindow();
    fireEvent.pointerUp(dragBar(100, 100), { pointerId: 1 });

    const backdrop = document.querySelector("[data-slot=content-backdrop]");
    expect(backdrop).not.toBeNull();
    fireEvent.pointerDown(backdrop as Element);
    fireEvent.click(backdrop as Element);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("dialog")).toBeDefined();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector("[data-slot=content-backdrop]")).toBeNull();
    expect(screen.getByText("The page").closest("[inert]")).toBeNull();

    expect(openWindow().style.transform).toBe("translate(400px, 40px)");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
