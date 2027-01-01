import { act, fireEvent, render, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentArea } from "./content-area";
import { FloatingWindow } from "./floating-window";

const WINDOW = { width: 400, height: 100 };
const TOKENS = {
  "--win-min-width": "320px",
  "--win-min-height": "80px",
  "--win-maximized-inset": "5px",
};
/** Over all of `content`, 5px from its sides and from the top and bottom of the screen. */
const MAXIMIZED = { transform: "translate(205px, 5px)", width: "790px", height: "590px" };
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
function App({
  resizable,
  maximizedByDefault,
  title = "Notes",
  footer,
}: {
  resizable?: boolean;
  maximizedByDefault?: boolean;
  title?: ReactNode;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <ContentArea>
        <p>The page</p>
        <FloatingWindow
          title={title}
          footer={footer}
          icon={null}
          tokens={TOKENS}
          resizable={resizable}
          maximizedByDefault={maximizedByDefault}
          open={open}
          onOpenChange={setOpen}
        >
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

function press(name: string): void {
  fireEvent.click(screen.getByRole("button", { name }));
}

/** Drags the title bar by `x` and `y`, without letting go. */
function dragBar(x: number, y: number): HTMLElement {
  const title = screen.getByRole("heading", { name: "Notes" });
  fireEvent.pointerDown(title, { button: 0, pointerId: 1, clientX: 500, clientY: 20 });
  fireEvent.pointerMove(title, { pointerId: 1, clientX: 500 + x, clientY: 20 + y });
  return title;
}

/** Drags the edges on `side` of the window by `x` and `y`, and lets go. */
function dragSide(side: string, x: number, y: number): void {
  const handle = document.querySelector(`[data-side="${side}"]`);
  if (handle === null) {
    throw new Error(`The window has no ${side} to drag.`);
  }
  fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 400, clientY: 40 });
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 400 + x, clientY: 40 + y });
  fireEvent.pointerUp(handle, { pointerId: 1 });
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
      if (!(this instanceof HTMLElement) || this.getAttribute("role") !== "dialog") {
        return content;
      }
      const { width, height } = this.style;
      return new DOMRect(
        0,
        0,
        Number.parseFloat(width) || WINDOW.width,
        Number.parseFloat(height) || WINDOW.height,
      );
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

  it("doesn't move by controls in its bar, such as a field for its name", () => {
    render(<App title={<input aria-label="Name" defaultValue="Notes" />} />);
    const window = openWindow();
    const field = screen.getByRole("textbox", { name: "Name" });

    fireEvent.pointerDown(field, { button: 0, pointerId: 1, clientX: 450, clientY: 20 });
    fireEvent.pointerMove(field, { pointerId: 1, clientX: 600, clientY: 90 });

    expect(window.style.transform).toBe("translate(400px, 40px)");
  });

  it("keeps its footer out of the content that scrolls", () => {
    render(<App footer={<button type="button">Done</button>} />);
    openWindow();

    const done = screen.getByRole("button", { name: "Done" });
    expect(done.closest("[data-slot=floating-window-footer]")).not.toBeNull();
    expect(done.closest(".win-content")).toBeNull();
    expect(screen.getByRole("button", { name: "Inside" }).closest(".win-content")).not.toBeNull();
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

  it("is no wider than the content area, so it leaves the sidebar beside it alone", () => {
    render(<App />);
    const window = openWindow();
    expect(window.style.getPropertyValue("--win-area-width")).toBe("800px");

    content = new DOMRect(64, 40, 326, 560);
    resized();
    expect(window.style.getPropertyValue("--win-area-width")).toBe("326px");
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

  it("can be resized unless it is told otherwise", () => {
    render(<App resizable={false} />);
    const window = openWindow();

    expect(window.querySelector("[data-side]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Resize with the arrow keys" })).toBeNull();
  });

  it("can be resized by default", () => {
    render(<App />);
    openWindow();

    expect(screen.getByRole("button", { name: "Resize with the arrow keys" })).toBeDefined();
  });

  it("is resized by its edges and corners, which the dim follows", () => {
    render(<App resizable />);
    const window = openWindow();

    dragSide("left", -50, 30);
    expect(window.style).toMatchObject({ transform: "translate(350px, 40px)", width: "450px" });
    // Its content still decides the height.
    expect(window.style.height).toBe("");

    dragSide("bottom right", 20, 60);
    expect(window.style).toMatchObject({
      transform: "translate(350px, 40px)",
      width: "470px",
      height: "160px",
    });
    expect(window.hasAttribute("data-dragging")).toBe(false);
    expect(hole()).toMatchObject({ left: "350px", top: "40px", width: "470px", height: "160px" });
  });

  it("keeps the opposite edge in place when a change of size is reported between moves", () => {
    render(<App resizable />);
    const window = openWindow();
    const left = document.querySelector('[data-side="left"]') as Element;
    fireEvent.pointerDown(left, { button: 0, pointerId: 1, clientX: 400, clientY: 60 });

    act(() => {
      fireEvent.pointerMove(left, { pointerId: 1, clientX: 450, clientY: 60 });
      for (const callback of observing) {
        callback();
      }
    });

    expect(window.style).toMatchObject({ transform: "translate(450px, 40px)", width: "350px" });
  });

  it("keeps to its smallest size and to the screen while resized", () => {
    render(<App resizable />);
    const window = openWindow();

    dragSide("top left", 900, 900);
    expect(window.style).toMatchObject({
      transform: "translate(480px, 60px)",
      width: "320px",
      height: "80px",
    });

    dragSide("bottom right", 5000, 5000);
    expect(window.style).toMatchObject({ width: "520px", height: "540px" });
  });

  it("is resized with the arrow keys on its corner", () => {
    render(<App resizable />);
    const window = openWindow();
    const corner = screen.getByRole("button", { name: "Resize with the arrow keys" });

    fireEvent.keyDown(corner, { key: "ArrowRight" });
    fireEvent.keyDown(corner, { key: "ArrowRight" });
    fireEvent.keyDown(corner, { key: "ArrowDown" });

    expect(window.style).toMatchObject({
      transform: "translate(400px, 40px)",
      width: "432px",
      height: "116px",
    });
  });

  it("stays where it was resized while the content area changes size", () => {
    render(<App resizable />);
    const window = openWindow();
    dragSide("right", 40, 0);

    content = new DOMRect(48, 40, 952, 560);
    resized();

    expect(window.style.transform).toBe("translate(400px, 40px)");
  });

  it("opens in its first size again", () => {
    render(<App resizable />);
    openWindow();
    dragSide("bottom right", 40, 40);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    const { width, height } = openWindow().style;
    expect([width, height]).toEqual(["", ""]);
  });

  it("is maximized over the content area, and goes back to its own place and size", () => {
    render(<App />);
    const window = openWindow();

    press("Maximize");
    expect(window.style).toMatchObject(MAXIMIZED);
    expect(window.dataset.resized).toBe("width height");
    expect(hole()).toMatchObject({ left: "205px", top: "5px", width: "790px", height: "590px" });

    press("Restore size");
    expect(window.style).toMatchObject({
      transform: "translate(400px, 40px)",
      width: "",
      height: "",
    });
    expect(window.dataset.resized).toBeUndefined();
  });

  it("goes back to where it was dragged and resized to after being maximized", () => {
    render(<App />);
    const window = openWindow();
    fireEvent.pointerUp(dragBar(-150, 80), { pointerId: 1 });
    dragSide("right", 40, 0);

    press("Maximize");
    press("Restore size");

    expect(window.style).toMatchObject({
      transform: "translate(250px, 120px)",
      width: "440px",
      height: "",
    });
  });

  it("neither moves nor resizes while maximized, but follows the content area", () => {
    render(<App />);
    const window = openWindow();
    press("Maximize");

    fireEvent.pointerUp(dragBar(-150, 80), { pointerId: 1 });
    expect(window.style).toMatchObject(MAXIMIZED);
    expect(window.querySelector("[data-side]")).toBeNull();

    content = new DOMRect(48, 40, 952, 560);
    resized();
    expect(window.style).toMatchObject({ transform: "translate(53px, 5px)", width: "942px" });
  });

  it("can open maximized, and restored where it would have opened", () => {
    render(<App maximizedByDefault />);
    const window = openWindow();
    expect(window.style).toMatchObject(MAXIMIZED);

    press("Restore size");
    expect(window.style).toMatchObject({ transform: "translate(400px, 40px)", width: "" });
  });

  it("is never maximized when it can't be resized", () => {
    render(<App resizable={false} maximizedByDefault />);

    expect(openWindow().style.transform).toBe("translate(400px, 40px)");
    expect(screen.queryByRole("button", { name: "Maximize" })).toBeNull();
  });

  it("dims the page around it, never under it, wherever it goes", () => {
    render(<App />);
    openWindow();
    expect(hole()).toMatchObject({ left: "400px", top: "40px", width: "400px", height: "100px" });

    fireEvent.pointerUp(dragBar(-150, 80), { pointerId: 1 });
    expect(hole()).toMatchObject({ left: "250px", top: "120px" });

    content = new DOMRect(48, 40, 952, 560);
    resized();
    expect(hole()).toMatchObject({ left: "250px", top: "120px" });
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
