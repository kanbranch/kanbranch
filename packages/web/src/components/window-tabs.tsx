import type { ReactNode } from "react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Tabs for a `FloatingWindow`'s `toolbar`, under its title, switching what it shows. Wrap the
 * window in `Tabs` and its content in a `TabsContent` per tab.
 */
export function WindowTabs({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TabsList aria-label={label} className="h-auto gap-1 bg-transparent p-0">
      {children}
    </TabsList>
  );
}

/** One of a window's tabs, pressed while it shows. */
export function WindowTab({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      className="h-7 flex-none rounded-[7px] px-2.5 text-[13px] group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-active dark:data-active:border-transparent dark:data-active:bg-active"
    >
      {children}
    </TabsTrigger>
  );
}
