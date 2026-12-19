import { ChevronDownIcon, ChevronUpIcon, SearchIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CONTROL_SURFACE } from "./control-surface";
import { IconButton } from "./icon-button";
import { PAGE_BAR_BUTTON } from "./page-bar";
import { useReturnFocus } from "./use-return-focus";

/** For a search that goes from match to match: where it is, and the way on. */
export interface SearchSteps {
  /** Where the search is, e.g. "2 of 5". */
  readonly status: string;
  /** Whether there is a match to go to. */
  readonly canStep: boolean;
  /** Goes to the next match, or with -1 back to the one before. */
  readonly onStep: (step: 1 | -1) => void;
}

const FIELD_BUTTON =
  "size-5 rounded-sm text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5";

/**
 * A button that opens into a search field, both named `label`, e.g. "Search boards". The field
 * shows what the URL holds, and writes each change there through `onQueryChange`; Escape or its
 * X empties and closes it.
 *
 * With `steps`, it shows where the search is and goes from match to match with Enter, Shift+Enter
 * or its arrows. With `shortcut`, Ctrl+F (Cmd+F) opens and focuses it, in place of the browser's
 * find, except in dialogs; pressed again in the field, it opens the browser's find. Its `variant`
 * `bar` fits it in a page's bar.
 */
export function SearchToggle({
  label,
  query,
  onQueryChange,
  steps,
  shortcut = false,
  variant = "outline",
}: {
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
  steps?: SearchSteps | undefined;
  shortcut?: boolean;
  variant?: "outline" | "bar";
}) {
  const [open, setOpen] = useState(query !== "");
  const [draft, setDraft] = useState(query);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useReturnFocus<HTMLButtonElement>(open);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (open && !wasOpen.current) {
      inputRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  // The URL changes from elsewhere too, such as the sidebar's Home link. While the viewer types,
  // it only trails behind the field.
  const followUrl = useEffectEvent((url: string) => {
    if (document.activeElement !== inputRef.current) {
      setDraft(url);
    }
  });
  useEffect(() => followUrl(query), [query]);

  const onFindKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isFindKey(event) || isInDialog(event.target) || event.target === inputRef.current) {
      return;
    }
    event.preventDefault();
    if (open) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      setOpen(true);
    }
  });
  useEffect(() => {
    if (!shortcut) {
      return;
    }
    const listener = (event: KeyboardEvent) => onFindKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [shortcut]);

  function change(next: string): void {
    setDraft(next);
    onQueryChange(next);
  }

  function close(): void {
    change("");
    setOpen(false);
  }

  if (!open) {
    return (
      <IconButton
        ref={buttonRef}
        label={label}
        onClick={() => setOpen(true)}
        variant={variant === "bar" ? "ghost" : "outline"}
        className={variant === "bar" ? cn(PAGE_BAR_BUTTON, "size-8") : undefined}
      >
        <SearchIcon aria-hidden />
      </IconButton>
    );
  }
  return (
    <div
      className={cn(
        CONTROL_SURFACE,
        "flex min-w-0 items-center gap-1.5 pr-1 pl-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
      )}
    >
      <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={label}
        value={draft}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          } else if (event.key === "Enter" && steps !== undefined) {
            event.preventDefault();
            steps.onStep(event.shiftKey ? -1 : 1);
          }
        }}
        className="w-[170px] min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
      />
      {steps !== undefined && (
        <>
          <span role="status" className="shrink-0 text-muted-foreground text-xs tabular-nums">
            {steps.status}
          </span>
          <span className="flex">
            <IconButton
              label="Previous match"
              variant="ghost"
              className={FIELD_BUTTON}
              disabled={!steps.canStep}
              onClick={() => steps.onStep(-1)}
            >
              <ChevronUpIcon aria-hidden />
            </IconButton>
            <IconButton
              label="Next match"
              variant="ghost"
              className={FIELD_BUTTON}
              disabled={!steps.canStep}
              onClick={() => steps.onStep(1)}
            >
              <ChevronDownIcon aria-hidden />
            </IconButton>
          </span>
        </>
      )}
      <IconButton label="Clear search" variant="ghost" className={FIELD_BUTTON} onClick={close}>
        <XIcon aria-hidden />
      </IconButton>
    </div>
  );
}

/** Whether `event` is the browser's find key, Ctrl+F or Cmd+F. */
function isFindKey(event: KeyboardEvent): boolean {
  return (
    event.key.toLowerCase() === "f" &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey
  );
}

function isInDialog(target: EventTarget | null): boolean {
  return (
    target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]') !== null
  );
}
