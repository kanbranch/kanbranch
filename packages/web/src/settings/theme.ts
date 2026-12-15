import { useSyncExternalStore } from "react";

/** The themes people can choose. `system` follows the device. */
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];

/** Where `public/theme.js`, which gives pages their colors, reads the choice. */
const STORAGE_KEY = "kanbranch-theme";

/** The theme chosen in this browser, `system` until someone chooses. */
function chosenTheme(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  return THEMES.find((theme) => theme === stored) ?? "system";
}

/** Changes the theme in this browser, in every open tab at once. */
export function chooseTheme(theme: Theme): void {
  localStorage.setItem(STORAGE_KEY, theme);
  // Browsers send this event to the other tabs only.
  window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: theme }));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** The theme chosen in this browser, current as it changes, here or in another tab. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, chosenTheme);
}
