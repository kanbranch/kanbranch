import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCOUNT, type AccountPreference } from "@/preferences/preferences";
import { usePreference, usePreferencesLoaded } from "@/preferences/use-preference";

const HELP_LINES = [
  "Drag a card to move it, or from its right edge to the card that should require it.",
  "Drag the background to select cards, or drag it with the right button to pan.",
  "Press a link to remove it.",
];

const HELP_CLOSED: AccountPreference = { owner: ACCOUNT, name: "tree-help-closed" };

/**
 * How to use the tree, until the viewer closes it. Their account keeps that it was closed, so
 * each account sees it until it closes it, on any device.
 */
export function TreeHelp() {
  const loaded = usePreferencesLoaded();
  const [closed, setClosed] = usePreference(
    HELP_CLOSED,
    (stored) => stored === "true",
    (value) => String(value),
  );
  // Waiting for the account's preferences, it doesn't show only to go away.
  if (!loaded || closed) {
    return null;
  }
  return (
    <aside
      aria-label="How to use the tree"
      className="flex items-start gap-2 rounded-md border bg-card/90 py-1.5 pr-1.5 pl-3 text-muted-foreground text-sm shadow-xs"
    >
      <ul className="flex flex-col gap-1 py-0.5">
        {HELP_LINES.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Close help"
        title="Close help"
        onClick={() => setClosed(true)}
      >
        <XIcon aria-hidden />
      </Button>
    </aside>
  );
}
