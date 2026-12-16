import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CONTROL_SURFACE } from "./control-surface";
import { IconButton } from "./icon-button";
import { useReturnFocus } from "./use-return-focus";

/**
 * A button that opens into a search field, both named `label`, e.g. "Search boards". The field
 * shows what the URL holds, and writes each change there through `onQueryChange`; Escape or its
 * X empties and closes it.
 */
export function SearchToggle({
  label,
  query,
  onQueryChange,
}: {
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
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
      <IconButton ref={buttonRef} label={label} onClick={() => setOpen(true)}>
        <SearchIcon aria-hidden />
      </IconButton>
    );
  }
  return (
    <div
      className={cn(
        CONTROL_SURFACE,
        "flex items-center gap-1.5 pr-1 pl-2 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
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
          }
        }}
        className="w-[170px] min-w-0 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:appearance-none"
      />
      <IconButton
        label="Clear search"
        variant="ghost"
        className="size-5 rounded-sm text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5"
        onClick={close}
      >
        <XIcon aria-hidden />
      </IconButton>
    </div>
  );
}
