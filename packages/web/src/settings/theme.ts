import { type CustomTheme, customTheme, DEFAULT_THEME_COLOR } from "./custom-theme";
import { clearSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** The themes people can choose. `system` follows the device; `custom` comes from one color. */
export const THEMES = ["light", "dark", "system", "custom"] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = "system";

/** Where `public/theme.js`, which gives pages their colors, reads the choices. */
const STORAGE_KEY = "kanbranch-theme";
const CUSTOM_STORAGE_KEY = "kanbranch-custom-theme";

/** Changes the theme in this browser, in every open tab at once. */
export function chooseTheme(theme: Theme): void {
  if (theme === "custom" && localStorage.getItem(CUSTOM_STORAGE_KEY) === null) {
    chooseThemeColor(DEFAULT_THEME_COLOR);
  }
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

/**
 * Makes the custom theme from `color`, in every open tab at once.
 *
 * @param color The page's background, as `#rrggbb`.
 */
export function chooseThemeColor(color: string): void {
  storeSetting(CUSTOM_STORAGE_KEY, JSON.stringify(customTheme(color)));
}

/** Goes back to the default color of custom themes, in every open tab at once. */
export function resetThemeColor(): void {
  chooseThemeColor(DEFAULT_THEME_COLOR);
}

/** The color of the custom theme in this browser, as `#rrggbb`. */
export function useThemeColor(): string {
  return storedCustomTheme(useStoredSetting(CUSTOM_STORAGE_KEY))?.color ?? DEFAULT_THEME_COLOR;
}

/** Derives the stored custom theme again, as this version of the app does. Call it on startup. */
export function refreshCustomTheme(): void {
  const stored = storedCustomTheme(localStorage.getItem(CUSTOM_STORAGE_KEY));
  if (stored !== undefined) {
    chooseThemeColor(stored.color);
  }
}

/** Whether pages are light or dark, or as the device says. */
export function useColorScheme(): Exclude<Theme, "custom"> {
  const theme = useTheme();
  const custom = storedCustomTheme(useStoredSetting(CUSTOM_STORAGE_KEY));
  if (theme !== "custom") {
    return theme;
  }
  // Without a color, theme.js follows the device.
  return custom === undefined ? "system" : custom.dark ? "dark" : "light";
}

/** What `chooseThemeColor` stored, the only one to write there. */
function storedCustomTheme(stored: string | null): CustomTheme | undefined {
  return stored === null ? undefined : (JSON.parse(stored) as CustomTheme);
}
