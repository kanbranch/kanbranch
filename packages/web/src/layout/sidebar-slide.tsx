import type { ComponentProps } from "react";
import { CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

/** The part of a `Collapsible` that slides open and closed in the sidebar, under its row. */
export function SidebarSlide({
  className,
  ...props
}: Omit<ComponentProps<typeof CollapsibleContent>, "className"> & { className?: string }) {
  return (
    <CollapsibleContent
      className={cn(
        "h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-100 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}
