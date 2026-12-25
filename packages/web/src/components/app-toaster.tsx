import { Toaster } from "@/components/ui/sonner";
import { useColorScheme } from "@/settings/theme";

/** Windows made as tall as the screen end in a row of buttons; toasts float clear above it. */
const WINDOW_FOOTER_CLEARANCE = { bottom: "calc(80px + var(--foot-bar-height))" };

/**
 * The app's toasts, at the bottom center and raised above the Save and Cancel buttons at the
 * foot of windows that reach the bottom of the screen.
 */
export function AppToaster() {
  return (
    <Toaster
      theme={useColorScheme()}
      position="bottom-center"
      offset={WINDOW_FOOTER_CLEARANCE}
      mobileOffset={WINDOW_FOOTER_CLEARANCE}
    />
  );
}
