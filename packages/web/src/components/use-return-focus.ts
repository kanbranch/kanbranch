import { type RefObject, useEffect, useRef } from "react";

/**
 * A ref for the control that opened something, such as a Rename button that turns into a form.
 * When `open` turns false again, focus goes back to that control, so keyboard users stay put.
 */
export function useReturnFocus<Control extends HTMLElement>(
  open: boolean,
): RefObject<Control | null> {
  const control = useRef<Control>(null);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (!open && wasOpen.current) {
      control.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  return control;
}
