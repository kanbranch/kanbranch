import { clearSetting, storeSetting, useStoredSetting } from "./stored-setting";

/** Where `public/theme.js`, which gives pages their glass, reads the choices. */
const GLASS_STORAGE_KEY = "kanbranch-glass";
const BLUR_STORAGE_KEY = "kanbranch-glass-blur";

/** How much glass may blur what is behind it, in px. The default is `--glass-blur` in index.css. */
export const GLASS_BLUR = { min: 3, max: 64, default: 32 } as const;

/** Turns the glass of the sidebar, windows and menus on or off, in every open tab at once. */
export function chooseGlass(on: boolean): void {
  storeSetting(GLASS_STORAGE_KEY, on ? "on" : "off");
}

/** Goes back to glass, in every open tab at once. */
export function resetGlass(): void {
  clearSetting(GLASS_STORAGE_KEY);
}

/** Whether surfaces are glass in this browser, as they are until someone turns it off. */
export function useGlass(): boolean {
  return useStoredSetting(GLASS_STORAGE_KEY) !== "off";
}

/** Changes the blur of the glass, in px, in every open tab at once. */
export function chooseGlassBlur(blur: number): void {
  storeSetting(BLUR_STORAGE_KEY, String(blur));
}

/** Goes back to the default blur, in every open tab at once. */
export function resetGlassBlur(): void {
  clearSetting(BLUR_STORAGE_KEY);
}

/** The blur of the glass in this browser, in px. */
export function useGlassBlur(): number {
  const stored = useStoredSetting(BLUR_STORAGE_KEY);
  return stored === null ? GLASS_BLUR.default : Number(stored);
}
