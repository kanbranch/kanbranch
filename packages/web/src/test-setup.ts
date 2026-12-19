import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest globals are off, so Testing Library cannot register its own cleanup.
afterEach(cleanup);

// The first use of a lazy part, such as the tree's layout, can take over the default second on a
// busy machine. Under Vitest's own 5 seconds, so that a failure still says what was missing.
configure({ asyncUtilTimeout: 4000 });

// jsdom lacks `matchMedia`. In tests no media query matches, unless one stubs it.
window.matchMedia = (media) =>
  Object.assign(new EventTarget(), {
    media,
    matches: false,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
  });

// jsdom has no layout, so no `scrollIntoView` either. Spy on this one to see what was scrolled to.
Element.prototype.scrollIntoView = () => {};

// jsdom lacks `ResizeObserver` too. This one never reports a change.
window.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
