import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ACCOUNT, type AccountPreference } from "@/preferences/preferences";
import { usePreference, usePreferencesLoaded } from "@/preferences/use-preference";
import { type TreeWheel, useTreeWheel } from "@/settings/tree-wheel";

type MouseInput = "left" | "right" | "wheel";

const MOUSE_INPUT_NAMES: Record<MouseInput, string> = {
  left: "Left mouse button",
  right: "Right mouse button",
  wheel: "Mouse wheel",
};

const WHEEL_HELP: Record<TreeWheel, string> = {
  zoom: "Scroll to zoom.",
  scroll: "Scroll to move up and down, and with Ctrl to zoom.",
};

const helpLines = (wheel: TreeWheel): readonly { input: MouseInput; text: string }[] => [
  { input: "left", text: "Drag a card to move it, or the background to select cards." },
  { input: "right", text: "Drag to pan." },
  { input: "wheel", text: WHEEL_HELP[wheel] },
  {
    input: "left",
    text: "Drag from a card's right dot to another card to link them. A card waits for the cards linked to its left.",
  },
  { input: "left", text: "Click a link to remove it, or to go to the card at either end." },
  { input: "left", text: "Double-click a card to edit it." },
];

const HELP_CLOSED: AccountPreference = { owner: ACCOUNT, name: "tree-help-closed" };

/**
 * How to use the tree, until the viewer closes it. Their account keeps that it was closed, so
 * each account sees it until it closes it, on any device.
 */
export function TreeHelp() {
  const loaded = usePreferencesLoaded();
  const wheel = useTreeWheel();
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
        {helpLines(wheel).map(({ input, text }) => {
          const name = MOUSE_INPUT_NAMES[input];
          return (
            <li key={text} className="flex items-start gap-2">
              <span title={name} className="mt-0.5 shrink-0 text-foreground">
                <MouseInputIcon input={input} />
                <span className="sr-only">{name}: </span>
              </span>
              {text}
            </li>
          );
        })}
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

/** A mouse with the button pressed, or the wheel turned, filled in. */
function MouseInputIcon({ input }: { input: MouseInput }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
    >
      {input === "left" && <path d="M12 3a6 6 0 0 0-6 6v1h6Z" fill="currentColor" />}
      {input === "right" && <path d="M12 3a6 6 0 0 1 6 6v1h-6Z" fill="currentColor" />}
      <rect x="6" y="3" width="12" height="18" rx="6" />
      {input === "wheel" ? <path d="M12 6v3" strokeWidth={3} /> : <path d="M12 3v7M6 10h12" />}
    </svg>
  );
}
