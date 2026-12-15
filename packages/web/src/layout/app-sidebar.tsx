import { Link, useLocation, useRouter } from "@tanstack/react-router";
import { HouseIcon, PanelLeftIcon } from "lucide-react";
import { type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { AccountMenu } from "@/auth/account-menu";
import { cn } from "@/lib/utils";
import { SidebarItem } from "./sidebar-item";
import { SidebarContext, type SidebarState, useSidebar, useSidebarState } from "./sidebar-state";
import { WorkspaceNav } from "./workspace-nav";

/**
 * The way around the app: home, workspaces with their boards, and the account, on a panel of glass
 * beside the page. It collapses to a rail of icons, which a click on any empty part expands; on
 * narrow screens it is a rail whose panel opens over the page. Its sizes are the `--sidebar-*`
 * tokens in `index.css`.
 */
export function AppSidebar({
  settingsOpen,
  onOpenSettings,
}: {
  settingsOpen: boolean;
  onOpenSettings: () => void;
}) {
  const sidebar = useSidebarState();
  const panelRef = useRef<HTMLDivElement>(null);
  useCloseOverlay(sidebar, panelRef);
  useExpandFromEmptyPart(sidebar, panelRef);

  return (
    <SidebarContext value={sidebar}>
      <div
        data-slot="sidebar"
        className="sticky top-0 z-20 h-dvh flex-none p-(--sidebar-inset) max-md:w-[calc(var(--sidebar-rail-width)+2*var(--sidebar-inset))]"
      >
        <div
          ref={panelRef}
          data-collapsed={sidebar.collapsed ? "" : undefined}
          className={cn(
            "glass-sidebar group/sidebar flex h-full w-(--sidebar-width) flex-col overflow-hidden p-2 [transition:var(--sidebar-transition)] motion-reduce:transition-none",
            "max-md:absolute max-md:inset-y-(--sidebar-inset) max-md:left-(--sidebar-inset) max-md:h-auto",
            // The rail's padding leaves its buttons the whole width, so focus rings aren't cut.
            "data-collapsed:w-(--sidebar-rail-width) data-collapsed:cursor-pointer data-collapsed:items-center data-collapsed:px-[calc((var(--sidebar-rail-width)-2px-2rem)/2)]",
          )}
        >
          <div
            className={cn(
              "flex min-h-0 flex-1 flex-col",
              // Laid out at its full width while the panel grows, so labels don't rewrap.
              sidebar.collapsed
                ? "items-center"
                : "w-[calc(var(--sidebar-width)-1rem-2px)] shrink-0",
            )}
          >
            <TitleBar />
            <div className="no-scrollbar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto group-data-collapsed/sidebar:items-center group-data-collapsed/sidebar:gap-2">
              <HomeItem />
              <WorkspaceNav />
            </div>
            <AccountMenu settingsOpen={settingsOpen} onOpenSettings={onOpenSettings} />
          </div>
        </div>
      </div>
    </SidebarContext>
  );
}

/** KanBranch's logo, at the same spot whether the sidebar is collapsed or not. */
function Logo() {
  return <img src="/favicon.svg" alt="" className="size-6 max-w-none" />;
}

/**
 * The logo and the app's name, which go home, and the button that collapses the sidebar. In the
 * rail the logo alone is left, and expands it.
 */
function TitleBar() {
  const { collapsed, toggle } = useSidebar();

  if (collapsed) {
    return (
      <SidebarItem
        type="button"
        icon={<Logo />}
        label="Expand sidebar"
        className="mb-3"
        onClick={toggle}
      />
    );
  }
  return (
    <div className="mb-3 flex h-8 shrink-0 items-center justify-between">
      <Link
        to="/"
        className="flex items-center gap-2 rounded-md py-1 pr-2 pl-[3px] font-semibold outline-none ring-ring focus-visible:ring-2"
      >
        <Logo />
        KanBranch
      </Link>
      <button
        type="button"
        aria-label="Collapse sidebar"
        title="Collapse sidebar (Ctrl+B)"
        className="grid size-7 place-items-center rounded-md text-muted-foreground outline-none ring-ring hover:bg-accent hover:text-foreground focus-visible:ring-2 [&>svg]:size-4"
        onClick={toggle}
      >
        <PanelLeftIcon aria-hidden />
      </button>
    </div>
  );
}

function HomeItem() {
  const atHome = useLocation({ select: ({ pathname }) => pathname === "/" });

  return (
    <SidebarItem
      icon={<HouseIcon aria-hidden />}
      label="Home"
      active={atHome}
      render={<Link to="/" />}
    />
  );
}

/**
 * Over the page, on narrow screens, the sidebar goes back to a rail when the viewer goes
 * somewhere or presses outside it.
 */
function useCloseOverlay(sidebar: SidebarState, panelRef: RefObject<HTMLElement | null>): void {
  const router = useRouter();
  const close = useEffectEvent(() => sidebar.closeOverlay());
  const closeFromOutside = useEffectEvent((event: PointerEvent) => {
    if (sidebar.overlay && !panelRef.current?.contains(event.target as Node)) {
      sidebar.closeOverlay();
    }
  });

  useEffect(() => router.subscribe("onBeforeNavigate", () => close()), [router]);
  useEffect(() => {
    const listener = (event: PointerEvent) => closeFromOutside(event);
    document.addEventListener("pointerdown", listener);
    return () => document.removeEventListener("pointerdown", listener);
  }, []);
}

/**
 * A click on any empty part of the rail expands it: a shortcut for the pointer, which the logo
 * button gives keyboards.
 */
function useExpandFromEmptyPart(
  sidebar: SidebarState,
  panelRef: RefObject<HTMLElement | null>,
): void {
  const expand = useEffectEvent((event: MouseEvent) => {
    const onControl = event.target instanceof Element && event.target.closest("a, button");
    if (sidebar.collapsed && !onControl) {
      sidebar.toggle();
    }
  });

  useEffect(() => {
    const panel = panelRef.current;
    const listener = (event: MouseEvent) => expand(event);
    panel?.addEventListener("click", listener);
    return () => panel?.removeEventListener("click", listener);
  }, [panelRef]);
}
