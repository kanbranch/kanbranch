import { useMatches } from "@tanstack/react-router";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { ContentArea } from "@/components/content-area";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { SettingsWindow } from "@/settings/settings-window";
import { NewBoardWindow } from "@/workspaces/new-board-window";
import { NewWorkspaceWindow } from "@/workspaces/new-workspace-window";
import { WorkspaceWindow } from "@/workspaces/workspace-window";
import { AppSidebar } from "./app-sidebar";
import { type AppWindow, type AppWindows, AppWindowsContext, workspaceIdOf } from "./app-windows";

/**
 * The frame around every signed-in page: the sidebar beside it, both over a grid of dots, unless
 * the page's route sets `staticData.dots` to false. It holds the app's windows, such as the
 * settings, so that they open over any page and stay open between them.
 */
export function AppLayout({ children }: { children: ReactNode }) {
  const [openWindow, setOpenWindow] = useState<AppWindow | undefined>(undefined);
  // Stable, so that a page can close its workspace's window when it goes away.
  const closeWorkspace = useCallback(
    (workspaceId: string) =>
      setOpenWindow((current) => (workspaceIdOf(current) === workspaceId ? undefined : current)),
    [],
  );
  const windows = useMemo<AppWindows>(
    () => ({
      open: openWindow,
      show: setOpenWindow,
      close: () => setOpenWindow(undefined),
      closeWorkspace,
    }),
    [openWindow, closeWorkspace],
  );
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
        <div data-slot="app-frame" className={cn("flex min-h-svh", dots && "dot-grid")}>
          <AppSidebar />
          <ContentArea>
            {children}
            <SettingsWindow open={openWindow === "settings"} onOpenChange={toggle("settings")} />
            <NewWorkspaceWindow
              open={openWindow === "new-workspace"}
              onOpenChange={toggle("new-workspace")}
            />
            <WorkspaceWindow />
            <NewBoardWindow />
          </ContentArea>
        </div>
      </AppWindowsContext>
    </TooltipProvider>
  );
}
