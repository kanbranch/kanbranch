import { useEffect, useEffectEvent, useState } from "react";
import {
  isCommand,
  keyBindingOf,
  MOUSE_BUTTONS,
  type ShortcutAction,
  useKeyBindings,
} from "./key-bindings";

/** The menus and lists whose items typing a letter looks for, and pop-ups over the page. */
const TAKES_LETTERS = '[role="menu"], [role="listbox"], [role="dialog"]';

/** Whether the press belongs to what has focus: text it edits, or a dialog asking a question. */
export function keepsKeysToItself(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [role="alertdialog"]') !== null)
  );
}

/** Whether a key without Ctrl, Cmd or Alt means something else to what has focus. */
function takesPlainKeys(target: EventTarget | null): boolean {
  return (
    keepsKeysToItself(target) ||
    (target instanceof Element && target.closest(TAKES_LETTERS) !== null)
  );
}

/**
 * Calls `onPress` on each press of the key the viewer has for `action`, anywhere on the page. Keys
 * without Ctrl, Cmd or Alt are left to fields, menus and windows. `onPress` decides whether to
 * keep the press from the browser, with `preventDefault`.
 */
export function useShortcut(
  action: ShortcutAction,
  onPress: (event: KeyboardEvent) => void,
  enabled = true,
): void {
  const binding = useKeyBindings()[action];
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (binding === null || event.defaultPrevented || keyBindingOf(event) !== binding) {
      return;
    }
    if (isCommand(binding) || !takesPlainKeys(event.target)) {
      onPress(event);
    }
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [enabled]);
}

/** Whether the key `binding` is held down, outside fields. Mouse buttons and null never are. */
export function useHeldKey(binding: string | null): boolean {
  const [held, setHeld] = useState(false);
  const key = binding !== null && MOUSE_BUTTONS.includes(binding) ? null : binding;

  useEffect(() => {
    if (key === null) {
      return;
    }
    const isKey = (event: KeyboardEvent) =>
      keyBindingOf({
        key: event.key,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
      }) === key;
    const listening = new AbortController();
    const { signal } = listening;
    const press = (event: KeyboardEvent) => {
      if (isKey(event) && !takesPlainKeys(event.target)) {
        setHeld(true);
      }
    };
    const release = (event: KeyboardEvent) => {
      if (isKey(event)) {
        setHeld(false);
      }
    };
    window.addEventListener("keydown", press, { signal });
    window.addEventListener("keyup", release, { signal });
    // The browser doesn't tell of keys let go in another window.
    window.addEventListener("blur", () => setHeld(false), { signal });
    return () => {
      listening.abort();
      setHeld(false);
    };
  }, [key]);

  return held;
}
