import { type RefObject, useLayoutEffect, useRef } from "react";

/** Marks a control `useFocusMarks` can send focus to. `name` must be safe in a CSS string. */
export function focusMark(name: string): { "data-focus-target": string } {
  return { "data-focus-target": name };
}

/**
 * Moves focus between the marked controls in a container, e.g. to the next row when the one in
 * use is removed. `focusAfterRender` takes effect once the change made with it has rendered.
 */
export function useFocusMarks<Container extends HTMLElement>(): {
  containerRef: RefObject<Container | null>;
  focusAfterRender: (name: string) => void;
} {
  const containerRef = useRef<Container>(null);
  const pendingName = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    const name = pendingName.current;
    if (name === undefined) {
      return;
    }
    pendingName.current = undefined;
    containerRef.current?.querySelector<HTMLElement>(`[data-focus-target="${name}"]`)?.focus();
  });

  return {
    containerRef,
    focusAfterRender: (name) => {
      pendingName.current = name;
    },
  };
}
