import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";

/** Where the sidebar keeps whether it is collapsed: per browser, like the theme. */
const STORAGE_KEY = "kanbranch-sidebar-collapsed";

/** Below Tailwind's `md`, the sidebar is a rail whose panel opens over the page. */
const NARROW_SCREEN = "(width < 48rem)";

export interface SidebarState {
  /** Shown as a rail of icons. */
  readonly collapsed: boolean;
  /** Open over the page, as on narrow screens, where it goes back to a rail after each step. */
  readonly overlay: boolean;
  readonly toggle: () => void;
  /** Back to the rail when the sidebar is open over the page; nothing otherwise. */
  readonly closeOverlay: () => void;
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
 * Whether the sidebar is collapsed. On wide screens it is the viewer's choice, kept for the next
 * visit; on narrow ones it starts as a rail and opens over the page only until the next step.
 * Ctrl+B (Cmd+B) toggles it.
 */
export function useSidebarState(): SidebarState {
  const narrow = useNarrowScreen();
  const [collapsedWhenWide, setCollapsedWhenWide] = useState(storedCollapsed);
  const [openWhenNarrow, setOpenWhenNarrow] = useState(false);
  const [wasNarrow, setWasNarrow] = useState(narrow);
  if (narrow !== wasNarrow) {
    setWasNarrow(narrow);
    setOpenWhenNarrow(false);
  }

  function toggle(): void {
    if (narrow) {
      setOpenWhenNarrow(!openWhenNarrow);
    } else {
      localStorage.setItem(STORAGE_KEY, String(!collapsedWhenWide));
      setCollapsedWhenWide(!collapsedWhenWide);
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "b" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      toggle();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return {
    collapsed: narrow ? !openWhenNarrow : collapsedWhenWide,
    overlay: narrow && openWhenNarrow,
    toggle,
    closeOverlay: () => setOpenWhenNarrow(false),
  };
}

function storedCollapsed(): boolean {
  return localStorage.getItem(STORAGE_KEY) === "true";
}

function useNarrowScreen(): boolean {
  return useSyncExternalStore(subscribeToScreen, () => window.matchMedia(NARROW_SCREEN).matches);
}

function subscribeToScreen(onChange: () => void): () => void {
  const query = window.matchMedia(NARROW_SCREEN);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
