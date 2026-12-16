import { createContext, useContext } from "react";
import type { WorkspacePanel } from "@/workspaces/workspace-panels";

/** A workspace's window, showing one of its panels. */
export interface WorkspaceWindowState {
  readonly kind: "workspace";
  readonly workspaceId: string;
  readonly panel: WorkspacePanel;
}

/** The window that makes a board in a workspace. */
export interface NewBoardWindowState {
  readonly kind: "new-board";
  readonly workspaceId: string;
}

/** The windows that open over any page, from the sidebar or a page. */
export type AppWindow = "settings" | "new-workspace" | WorkspaceWindowState | NewBoardWindowState;

export interface AppWindows {
  /** The window open over the page, if any: one at a time. */
  readonly open: AppWindow | undefined;
  /** Opens `window` in place of any other. */
  readonly show: (window: AppWindow) => void;
  /** Closes the open window, if any. */
  readonly close: () => void;
  /**
   * Closes the open window if it belongs to the workspace `workspaceId`, such as its members.
   * The same between renders.
   */
  readonly closeWorkspace: (workspaceId: string) => void;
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

/** The workspace `open` belongs to, if it is one of a workspace's windows. */
export function workspaceIdOf(open: AppWindow | undefined): string | undefined {
  return typeof open === "object" ? open.workspaceId : undefined;
}

/** The workspace window `open` is, if it is one. */
export function workspaceWindowOf(open: AppWindow | undefined): WorkspaceWindowState | undefined {
  return typeof open === "object" && open.kind === "workspace" ? open : undefined;
}

/** The new board window `open` is, if it is one. */
export function newBoardWindowOf(open: AppWindow | undefined): NewBoardWindowState | undefined {
  return typeof open === "object" && open.kind === "new-board" ? open : undefined;
}

/** The panel `open` shows of the workspace `workspaceId`, if it shows one. */
export function workspacePanelOf(
  open: AppWindow | undefined,
  workspaceId: string,
): WorkspacePanel | undefined {
  const window = workspaceWindowOf(open);
  return window?.workspaceId === workspaceId ? window.panel : undefined;
}
