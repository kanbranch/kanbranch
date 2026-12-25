import type { ReactNode } from "react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Tabs for a `FloatingWindow`'s `toolbar`, under its title, switching what it shows. Wrap the
 * window in `Tabs` and its content in a `TabsContent` per tab. In a window too narrow for them, as
 * on a phone, they scroll sideways, fading out at an edge with more beyond.
 */
export function WindowTabs({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TabsList
      aria-label={label}
      // Room around the tabs for a focused one's ring, which the scrolling would cut off.
      className="no-scrollbar scroll-fade-x -m-1 h-auto max-w-[calc(100%+8px)] justify-start gap-1 overflow-x-auto bg-transparent p-1 *:shrink-0"
    >
      {children}
    </TabsList>
  );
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
