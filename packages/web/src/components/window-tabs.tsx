import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { type HiddenSides, hiddenSides, hidesSide } from "@/components/scroll-overflow";
import { Button } from "@/components/ui/button";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * Tabs for a `FloatingWindow`'s `toolbar`, under its title, switching what it shows. Wrap the
 * window in `Tabs` and its content in a `TabsContent` per tab. In a window too narrow for them, as
 * on a phone, they scroll sideways, fading out at an edge with more beyond, where an arrow scrolls
 * to the tabs there.
 */
export function WindowTabs({ label, children }: { label: string; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const hidden = useHiddenSides(list);

  function scrollTowards(side: "start" | "end") {
    const element = list.current;
    if (element !== null) {
      const step = element.clientWidth * SCROLL_STEP;
      element.scrollBy({ left: side === "start" ? -step : step });
    }
  }

  return (
    // Room around the tabs for a focused one's ring, which the scrolling would cut off.
    <div className="relative -m-1">
      <TabsList
        ref={list}
        aria-label={label}
        className="no-scrollbar scroll-fade-x h-auto max-w-full justify-start gap-1 overflow-x-auto bg-transparent p-1 motion-safe:scroll-smooth *:shrink-0"
      >
        {children}
      </TabsList>
      {hidesSide(hidden, "start") && (
        <MoreTabsButton side="start" onClick={() => scrollTowards("start")} />
      )}
      {hidesSide(hidden, "end") && (
        <MoreTabsButton side="end" onClick={() => scrollTowards("end")} />
      )}
    </div>
  );
}

/** How much of the width it shows an arrow scrolls the tabs by. */
const SCROLL_STEP = 0.7;

/**
 * A round arrow over an edge of the tabs with more of them beyond, which scrolls to them. Left out
 * of the keyboard's order, as the arrow keys go from tab to tab.
 */
function MoreTabsButton({ side, onClick }: { side: "start" | "end"; onClick: () => void }) {
  const label = side === "start" ? "Earlier tabs" : "More tabs";
  return (
    <Button
      size="icon-xs"
      variant="outline"
      tabIndex={-1}
      aria-label={label}
      title={label}
      className={cn(
        "absolute top-1/2 -translate-y-1/2 rounded-full bg-card shadow-xs hover:bg-muted dark:bg-card dark:hover:bg-muted",
        side === "start" ? "left-0" : "right-0",
      )}
      onClick={onClick}
    >
      {side === "start" ? <ChevronLeftIcon aria-hidden /> : <ChevronRightIcon aria-hidden />}
    </Button>
  );
}

/**
 * The sides of the list `list` holds that have more of it beyond, kept as it scrolls and as it
 * and its items change size, e.g. when the window does or a font loads.
 */
function useHiddenSides(list: RefObject<HTMLElement | null>): HiddenSides {
  const [hidden, setHidden] = useState<HiddenSides>("none");
  useLayoutEffect(() => {
    const element = list.current;
    if (element === null) {
      return;
    }
    const measure = () =>
      setHidden(hiddenSides(element.scrollLeft, element.clientWidth, element.scrollWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const item of element.children) {
      observer.observe(item);
    }
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", measure);
    };
  }, [list]);
  return hidden;
}

/** One of a window's tabs, pressed while it shows. */
export function WindowTab({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      // Browsers leave a tab that shows in part where it is when it takes the focus.
      onFocus={(event) =>
        event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })
      }
      className="h-7 flex-none scroll-mx-(--scroll-fade-size) rounded-[7px] px-2.5 text-[13px] group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-active dark:data-active:border-transparent dark:data-active:bg-active"
    >
      {children}
    </TabsTrigger>
  );
}
