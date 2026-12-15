import { useEffect, useEffectEvent } from "react";

/**
 * Runs `onEscape` when Escape is pressed anywhere on the page. Dialogs and panels over the page
 * keep the key to themselves, and so does text still being composed with an input method.
 */
export function useEscapeKey(onEscape: () => void): void {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) {
      onEscape();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}
