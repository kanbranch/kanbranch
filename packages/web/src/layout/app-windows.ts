import { createContext, useContext } from "react";

/** The windows that open over any page, from the sidebar or a page. */
export type AppWindow = "settings" | "new-workspace";

export interface AppWindows {
  /** The window open over the page, if any: one at a time. */
  readonly open: AppWindow | undefined;
  /** Opens `window` in place of any other. */
  readonly show: (window: AppWindow) => void;
}

export const AppWindowsContext = createContext<AppWindows | null>(null);

/**
 * The app's windows, which `AppLayout` holds.
 *
 * @throws Error outside `AppLayout`.
 */
export function useAppWindows(): AppWindows {
  const windows = useContext(AppWindowsContext);
  if (windows === null) {
    throw new Error("useAppWindows must be used within the AppLayout.");
  }
  return windows;
}
