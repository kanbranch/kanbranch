import { type ReactNode, useState } from "react";
import { ContentArea } from "@/components/content-area";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SettingsWindow } from "@/settings/settings-window";
import { AppSidebar } from "./app-sidebar";

/**
 * The frame around every signed-in page: the sidebar beside it, both over the page's dots. It
 * holds the settings window, so that it opens over any page and stays open between them.
 */
export function AppLayout({ children }: { children: ReactNode }) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <TooltipProvider>
      <div data-slot="app-frame" className="dot-grid flex min-h-svh">
        <AppSidebar settingsOpen={settingsOpen} onOpenSettings={() => setSettingsOpen(true)} />
        <ContentArea>
          {children}
          <SettingsWindow open={settingsOpen} onOpenChange={setSettingsOpen} />
        </ContentArea>
      </div>
    </TooltipProvider>
  );
}
