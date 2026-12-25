import { useMatches, useParams } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { AgentTokenWindow } from "@/agents/agent-token-window";
import { BoardHistoryWindow } from "@/boards/board-history-window";
import { BoardSettingsWindow } from "@/boards/board-settings-window";
import { CardWindow } from "@/boards/card-window";
import { ColumnWindow } from "@/boards/column-window";
import { UndoHistory, UndoHistoryContext } from "@/boards/undo-history";
import { BoardViewMemory, BoardViewMemoryContext } from "@/boards/view-memory";
import { ContentArea } from "@/components/content-area";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useNarrowScreen } from "@/components/use-narrow-screen";
import { cn } from "@/lib/utils";
import { SettingsWindow } from "@/settings/settings-window";
import { NewBoardWindow } from "@/workspaces/new-board-window";
import { NewWorkspaceWindow } from "@/workspaces/new-workspace-window";
import { WorkspaceWindow } from "@/workspaces/workspace-window";
import { AppFootBar } from "./app-foot-bar";
import { AppSidebar } from "./app-sidebar";
import { type AppWindow, type AppWindows, AppWindowsContext, ownerIdOf } from "./app-windows";
import { useLiveEvents } from "./use-live-events";

/**
 * The frame around every signed-in page: the sidebar beside it, or on phones a bar at
 * the foot of the screen, all over a grid of dots, unless the page's route sets `staticData.dots` to false. It holds the app's windows, such as the
 * settings, so that they open over any page and stay open between them. A workspace's or a board's
 * own windows close when its pages are left, but stay open between a board's views. It keeps
 * what the viewer did on each board in this tab, for Ctrl+Z, and where they left its views.
 */
export function AppLayout({ children }: { children: ReactNode }) {
  const [openWindow, setOpenWindow] = useState<AppWindow | undefined>(undefined);
  const [undoHistory] = useState(() => new UndoHistory());
  const [viewMemory] = useState(() => new BoardViewMemory());
  const pageOwnerId = useParams({
    strict: false,
    select: ({ workspaceId, boardId }) => workspaceId ?? boardId,
  });
  useLiveEvents(useParams({ strict: false, select: ({ boardId }) => boardId }));
  useEffect(() => {
    if (pageOwnerId === undefined) {
      return undefined;
    }
    return () =>
      setOpenWindow((current) => (ownerIdOf(current) === pageOwnerId ? undefined : current));
  }, [pageOwnerId]);
  const windows = useMemo<AppWindows>(
    () => ({
      open: openWindow,
      show: setOpenWindow,
      close: () => setOpenWindow(undefined),
    }),
    [openWindow],
  );
  const narrow = useNarrowScreen();
  const dots = useMatches({
    select: (matches) => matches.every(({ staticData }) => staticData.dots !== false),
  });

  /** Opens or closes `window`, leaving another alone. */
  function toggle(window: AppWindow): (open: boolean) => void {
    return (open) =>
      setOpenWindow((current) => (open ? window : current === window ? undefined : current));
  }

  return (
    <TooltipProvider>
      <AppWindowsContext value={windows}>
        <UndoHistoryContext value={undoHistory}>
          <BoardViewMemoryContext value={viewMemory}>
            <div
              data-slot="app-frame"
              className={cn("app-frame flex min-h-svh", dots && "dot-grid")}
            >
              {!narrow && <AppSidebar />}
              <ContentArea>
                {children}
                <SettingsWindow
                  open={openWindow === "settings"}
                  onOpenChange={toggle("settings")}
                />
                <NewWorkspaceWindow
                  open={openWindow === "new-workspace"}
                  onOpenChange={toggle("new-workspace")}
                />
                <WorkspaceWindow />
                <AgentTokenWindow />
                <NewBoardWindow />
                <BoardSettingsWindow />
                <BoardHistoryWindow />
                <ColumnWindow />
                <CardWindow />
              </ContentArea>
              {narrow && <AppFootBar />}
            </div>
          </BoardViewMemoryContext>
        </UndoHistoryContext>
      </AppWindowsContext>
    </TooltipProvider>
  );
}
