import { createContext, useContext, useState } from "react";
import type { WorkspacePanel } from "@/workspaces/workspace-panels";

/** A workspace's window, showing one of its panels. */
export interface WorkspaceWindowState {
  readonly kind: "workspace";
  readonly workspaceId: string;
  readonly panel: WorkspacePanel;
}

/**
 * The window with a token the API just made for an agent of a workspace, whose secret it never
 * shows again.
 */
export interface AgentTokenWindowState {
  readonly kind: "agent-token";
  readonly workspaceId: string;
  readonly agentName: string;
  readonly secret: string;
}

/** The window that makes a board in a workspace. */
export interface NewBoardWindowState {
  readonly kind: "new-board";
  readonly workspaceId: string;
}

/** The window with a board's settings. */
export interface BoardSettingsWindowState {
  readonly kind: "board-settings";
  readonly boardId: string;
}

/** The window with a board's history. */
export interface BoardHistoryWindowState {
  readonly kind: "board-history";
  readonly boardId: string;
}

/** The window that adds a column to a board, or changes one of its columns. */
export interface ColumnWindowState {
  readonly kind: "column";
  readonly boardId: string;
  /** Undefined for a new column. */
  readonly columnId: string | undefined;
}

/** The window that edits a card on a board. */
export interface CardWindowState {
  readonly kind: "card";
  readonly boardId: string;
  readonly cardId: string;
  /** Also shows the card on the board behind, when it opens from elsewhere, such as the history. */
  readonly reveal?: boolean;
}

/** The windows that open over any page, from the sidebar or a page. */
export type AppWindow =
  | "settings"
  | "new-workspace"
  | WorkspaceWindowState
  | AgentTokenWindowState
  | NewBoardWindowState
  | BoardSettingsWindowState
  | BoardHistoryWindowState
  | ColumnWindowState
  | CardWindowState;

export interface AppWindows {
  /** The window open over the page, if any: one at a time. */
  readonly open: AppWindow | undefined;
  /** Opens `window` in place of any other. */
  readonly show: (window: AppWindow) => void;
  /** Closes the open window, if any. */
  readonly close: () => void;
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

/**
 * The window to draw for `open`: itself, or the last one while it closes, so that it doesn't
 * blank out.
 */
export function useShownWindow<Shown extends AppWindow>(
  open: Shown | undefined,
): Shown | undefined {
  const [shown, setShown] = useState<Shown | undefined>(open);
  if (open !== undefined && open !== shown) {
    setShown(open);
  }
  return open ?? shown;
}

/**
 * A number that changes each time `open` becomes another window, for a window to key its form
 * by, so that it starts afresh each time it opens.
 */
export function useOpeningCount(open: AppWindow | undefined): number {
  const [last, setLast] = useState({ open, count: 0 });
  if (open === last.open) {
    return last.count;
  }
  const count = open === undefined ? last.count : last.count + 1;
  setLast({ open, count });
  return count;
}

/** The id of the workspace or board `open` belongs to, if it is one of theirs. */
export function ownerIdOf(open: AppWindow | undefined): string | undefined {
  if (typeof open !== "object") {
    return undefined;
  }
  return "boardId" in open ? open.boardId : open.workspaceId;
}

/** The workspace window `open` is, if it is one. */
export function workspaceWindowOf(open: AppWindow | undefined): WorkspaceWindowState | undefined {
  return typeof open === "object" && open.kind === "workspace" ? open : undefined;
}

/** The agent token window `open` is, if it is one. */
export function agentTokenWindowOf(open: AppWindow | undefined): AgentTokenWindowState | undefined {
  return typeof open === "object" && open.kind === "agent-token" ? open : undefined;
}

/** The new board window `open` is, if it is one. */
export function newBoardWindowOf(open: AppWindow | undefined): NewBoardWindowState | undefined {
  return typeof open === "object" && open.kind === "new-board" ? open : undefined;
}

/** The board settings window `open` is, if it is one. */
export function boardSettingsWindowOf(
  open: AppWindow | undefined,
): BoardSettingsWindowState | undefined {
  return typeof open === "object" && open.kind === "board-settings" ? open : undefined;
}

/** The board history window `open` is, if it is one. */
export function boardHistoryWindowOf(
  open: AppWindow | undefined,
): BoardHistoryWindowState | undefined {
  return typeof open === "object" && open.kind === "board-history" ? open : undefined;
}

/** The column window `open` is, if it is one. */
export function columnWindowOf(open: AppWindow | undefined): ColumnWindowState | undefined {
  return typeof open === "object" && open.kind === "column" ? open : undefined;
}

/** The card window `open` is, if it is one. */
export function cardWindowOf(open: AppWindow | undefined): CardWindowState | undefined {
  return typeof open === "object" && open.kind === "card" ? open : undefined;
}

/** The panel `open` shows of the workspace `workspaceId`, if it shows one. */
export function workspacePanelOf(
  open: AppWindow | undefined,
  workspaceId: string,
): WorkspacePanel | undefined {
  const window = workspaceWindowOf(open);
  return window?.workspaceId === workspaceId ? window.panel : undefined;
}
