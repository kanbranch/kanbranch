import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ContentBar, type WindowTokens } from "./content-area";
import { NameInitial } from "./name-initial";

/**
 * The classes of a bar's buttons and links: quiet until pressed or current, when they show what
 * is open.
 */
export const PAGE_BAR_BUTTON =
  "h-8 rounded-lg text-(--ws-bar-text) text-[13px] aria-pressed:bg-active aria-pressed:text-foreground aria-[current=page]:bg-active aria-[current=page]:text-foreground";

/** The size and dim of the windows a bar's buttons open, for `FloatingWindow`'s `tokens`. */
export const PAGE_BAR_WINDOW_TOKENS: WindowTokens = {
  "--win-width": "var(--ws-window-width)",
  "--win-backdrop-dim": "var(--ws-window-dim)",
};

/**
 * The top of a page, such as a workspace's or a board's: a bar of the sidebar's glass, which
 * stays at the top as the page scrolls and in use above a window's dim (`ContentBar`). What
 * names the page goes on its left, `children`, its controls, on its right. Labels inside it can
 * hide on narrow bars with `@md/bar:`.
 */
export function PageBar({
  title,
  fullWidth = false,
  children,
}: {
  title: ReactNode;
  /** Spans the page (`--ws-bar-full-width`), as over a board's views, instead of `--ws-bar-width`. */
  fullWidth?: boolean;
  children: ReactNode;
}) {
  return (
    <ContentBar>
      <header
        className={cn(
          "glass-sidebar ws-bar @container/bar pointer-events-auto mx-auto mt-(--ws-bar-top) flex min-h-(--ws-bar-min-height) flex-wrap items-center justify-between gap-2 p-2 max-md:w-[calc(100%-1rem)]",
          fullWidth ? "w-(--ws-bar-full-width)" : "w-(--ws-bar-width)",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5 pl-1">{title}</div>
        {children}
      </header>
    </ContentBar>
  );
}

/** A workspace's initial in a tile, at the start of a bar. */
export function PageBarBadge({ name }: { name: string }) {
  return (
    <NameInitial
      name={name}
      className="size-[26px] rounded-[8px] border bg-card font-bold text-[11px]"
    />
  );
}

/** A thin line between groups of a bar's buttons. */
export function PageBarDivider() {
  return <span aria-hidden className="mx-1 h-[18px] w-px bg-border" />;
}
