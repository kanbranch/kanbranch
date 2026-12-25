import { useSyncExternalStore } from "react";

/** Below Tailwind's `md`, as on phones; the same as `index.css`'s media queries. */
const NARROW_SCREEN = "(width < 48rem)";

/** Whether the screen is as narrow as a phone's, kept current as it changes. */
export function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribeToScreen, () => window.matchMedia(NARROW_SCREEN).matches);
}

function subscribeToScreen(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW_SCREEN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
