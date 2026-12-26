import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A name being edited in place, where there is no room for buttons: Enter or leaving the field
 * keeps the new name, Escape the old. Keys pressed in it stay in it, so a menu around it doesn't
 * take them for its own.
 */
export function NameField({
  label,
  name,
  maxLength,
  className,
  onDone,
}: {
  label: string;
  name: string;
  maxLength: number;
  className?: string;
  /**
   * Called once, with the new name, trimmed, or undefined when it is empty or the same, and
   * whether a key ended it, after which the focus needs a place to go.
   */
  onDone: (newName: string | undefined, byKey: boolean) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const isDone = useRef(false);
  // Selecting the text focuses the field too.
  useEffect(() => field.current?.select(), []);

  function finish(typed: string, byKey: boolean): void {
    // Removing the field blurs it.
    if (!isDone.current) {
      isDone.current = true;
      const newName = typed.trim();
      onDone(newName === "" || newName === name ? undefined : newName, byKey);
    }
  }

  return (
    <input
      ref={field}
      aria-label={label}
      defaultValue={name}
      maxLength={maxLength}
      className={cn(
        "rounded-sm bg-card px-1.5 text-foreground text-sm outline-none ring-2 ring-ring",
        className,
      )}
      onBlur={(event) => finish(event.target.value, false)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          finish(event.currentTarget.value, true);
        } else if (event.key === "Escape") {
          finish(name, true);
        }
      }}
    />
  );
}
