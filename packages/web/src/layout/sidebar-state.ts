import { createContext, useContext, useState } from "react";
import { useShortcut } from "@/settings/use-shortcut";

/** Where the sidebar keeps whether it is collapsed: per browser, like the theme. */
const STORAGE_KEY = "kanbranch-sidebar-collapsed";

export interface SidebarState {
  /** Shown as a rail of icons. */
  readonly collapsed: boolean;
  readonly toggle: () => void;
}

export const SidebarContext = createContext<SidebarState | null>(null);

/**
 * The state of the sidebar around the caller.
 *
 * @throws Error outside `AppSidebar`.
 */
export function useSidebar(): SidebarState {
  const sidebar = useContext(SidebarContext);
  if (sidebar === null) {
    throw new Error("useSidebar must be used within the AppSidebar.");
  }
  return sidebar;
}

/**
 * Whether the sidebar is collapsed: the viewer's choice, kept for the next visit. A
 * shortcut toggles it.
 */
export function useSidebarState(): SidebarState {
  const [collapsed, setCollapsed] = useState(storedCollapsed);

  function toggle(): void {
    localStorage.setItem(STORAGE_KEY, String(!collapsed));
    setCollapsed(!collapsed);
  }

  useShortcut("toggleSidebar", (event) => {
    event.preventDefault();
    toggle();
  });

  return { collapsed, toggle };
}

function storedCollapsed(): boolean {
  return localStorage.getItem(STORAGE_KEY) === "true";
}
