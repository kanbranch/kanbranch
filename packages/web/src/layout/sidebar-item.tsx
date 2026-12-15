import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useSidebar } from "./sidebar-state";

/**
 * One entry of the sidebar: an icon and its label, or in the rail the icon alone, named by a
 * tooltip. A button unless `render` gives another element, such as `<Link to="/" />`.
 */
export function SidebarItem({
  icon,
  label,
  active = false,
  render,
  disabled,
  className,
  children,
  ref,
  ...props
}: Omit<ComponentProps<"button">, "children"> & {
  icon?: ReactNode;
  label: string;
  /** Where the viewer is, or what is open. */
  active?: boolean;
  render?: ReactElement;
  /** Shown after the label, and not in the rail. */
  children?: ReactNode;
}) {
  const { collapsed } = useSidebar();
  // On the element itself: given to a tooltip's trigger, `disabled` only turns the tooltip off.
  const element = render ?? <button type="button" disabled={disabled} />;
  const item = useRender({
    render: collapsed ? <TooltipTrigger render={element} /> : element,
    ref,
    props: mergeProps<"button">(
      {
        "aria-label": collapsed ? label : undefined,
        className: cn(
          "flex h-8 w-full shrink-0 items-center gap-2 rounded-md px-2 text-left font-medium text-sidebar-foreground text-sm outline-none ring-ring focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-50 not-data-active:hover:bg-accent data-active:bg-sidebar-accent [&>svg]:size-4 [&>svg]:shrink-0",
          collapsed && "w-8 justify-center px-0",
          className,
        ),
        children: (
          <>
            {icon}
            {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
            {!collapsed && children}
          </>
        ),
      },
      props,
    ),
    state: { active },
  });

  if (!collapsed) {
    return item;
  }
  return (
    <Tooltip>
      {item}
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
