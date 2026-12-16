import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { errorMessage } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** The longest name the API takes for workspaces, boards, columns and agents. */
export const MAX_NAME_LENGTH = 200;

/**
 * A one-field form for naming something new or renaming it, such as a board, or titling a card.
 *
 * Names are trimmed, as the API stores them. While `onSubmit` runs the form waits; if it
 * fails, the reason shows below and the name stays, so it can be fixed. A form without
 * `initialName` creates things: it empties itself after each success, ready for the next.
 */
export function NameForm({
  label,
  hideLabel = false,
  initialName = "",
  placeholder,
  maxLength = MAX_NAME_LENGTH,
  submitLabel,
  pendingLabel = submitLabel,
  focusOnMount = false,
  onSubmit,
  onCancel,
  className,
}: {
  label: string;
  /** Keep the label for screen readers only, where the context already says what it is. */
  hideLabel?: boolean;
  initialName?: string;
  placeholder?: string;
  /** Defaults to the longest name the API takes; card titles may be longer. */
  maxLength?: number;
  submitLabel: string;
  pendingLabel?: string;
  /** Puts the cursor in the field when the form appears, e.g. after a Rename button. */
  focusOnMount?: boolean;
  /** Rejects when the name was not taken; the form shows why. */
  onSubmit: (name: string) => Promise<unknown>;
  /** Adds a Cancel button, also bound to Escape. Submitting an unchanged name cancels too. */
  onCancel?: () => void;
  className?: string;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(initialName);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const name = draft.trim();
  const unchanged = name === initialName.trim();

  useEffect(() => {
    if (focusOnMount) {
      input.current?.focus();
    }
  }, [focusOnMount]);

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (unchanged) {
      onCancel?.();
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      await onSubmit(name);
      if (initialName === "") {
        setDraft("");
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className={cn("flex flex-col gap-1.5", className)}
      onSubmit={(event) => void submit(event)}
    >
      <Label htmlFor={inputId} className={cn(hideLabel && "sr-only")}>
        {label}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          ref={input}
          id={inputId}
          required
          maxLength={maxLength}
          placeholder={placeholder}
          value={draft}
          readOnly={pending}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && onCancel !== undefined) {
              // Only the form closes, not a window or dialog it is in.
              event.preventDefault();
              event.stopPropagation();
              onCancel();
            }
          }}
        />
        <Button
          type="submit"
          disabled={pending || name === "" || (unchanged && onCancel === undefined)}
        >
          {pending ? pendingLabel : submitLabel}
        </Button>
        {onCancel !== undefined && (
          <Button type="button" variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {error !== undefined && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </form>
  );
}
