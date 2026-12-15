import { clearSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** The themes people can choose. `system` follows the device. */
export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "system";

/** Where `public/theme.js`, which gives pages their colors, reads the choice. */
const STORAGE_KEY = "kanbranch-theme";

/** Changes the theme in this browser, in every open tab at once. */
export function chooseTheme(theme: Theme): void {
  storeSetting(STORAGE_KEY, theme);
}

/** Goes back to the default theme, in every open tab at once. */
export function resetTheme(): void {
  clearSetting(STORAGE_KEY);
}

/** The theme chosen in this browser, or the default until someone chooses. */
export function useTheme(): Theme {
  const stored = useStoredSetting(STORAGE_KEY);
  return THEMES.find((theme) => theme === stored) ?? DEFAULT_THEME;
}
