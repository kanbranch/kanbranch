import { Toaster } from "@/components/ui/sonner";
import { useColorScheme } from "@/settings/theme";

/** Side panels end in a 64px row of buttons; toasts float clear above it. */
const PANEL_FOOTER_CLEARANCE = { bottom: 80 };

/**
 * The app's toasts, at the bottom center and raised above the Save and Cancel buttons at the
 * foot of side panels, which take the right of wide screens and most of narrow ones.
 */
export function AppToaster() {
  return (
    <Toaster
      theme={useColorScheme()}
      position="bottom-center"
      offset={PANEL_FOOTER_CLEARANCE}
      mobileOffset={PANEL_FOOTER_CLEARANCE}
    />
  );
}
