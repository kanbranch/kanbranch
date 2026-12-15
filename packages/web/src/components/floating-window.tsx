import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import {
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Dialog, DialogClose, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { useContentArea } from "./content-area";

type ContentArea = ReturnType<typeof useContentArea>;

import { keptOnScreen, openingPosition, type Point, type Size } from "./window-position";

interface WindowProps {
  title: string;
  /** Drawn before the title, e.g. `<SettingsIcon />`. */
  icon: ReactNode;
  children: ReactNode;
}

/**
 * A window of clear glass over the page, for every pop-up that isn't a question to answer first.
 * It opens over the content area, which it dims around it but not under it, so the glass stays
 * clear. Its title bar drags it anywhere on the screen. The sidebar stays in use, and the window
 * stays open while the page behind changes. Only its X or Escape closes it, and it opens in its
 * first place again.
 *
 * Its looks come from the `--win-*` tokens in `index.css`. Use it within `ContentArea`.
 */
export function FloatingWindow({
  open,
  onOpenChange,
  ...panel
}: WindowProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const contentArea = useContentArea(open);

  return (
    <Dialog modal={false} disablePointerDismissal open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <WindowPanel contentArea={contentArea} {...panel} />
      </DialogPortal>
    </Dialog>
  );
}

function WindowPanel({
  title,
  icon,
  children,
  contentArea,
}: WindowProps & { contentArea: ContentArea }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const { position, dragging, barHandlers } = useWindowPosition(panelRef, contentArea);
  const size = useSize(panelRef);
  useLayoutEffect(
    () => (size === undefined ? undefined : contentArea.clearUnder({ ...position, ...size })),
    [contentArea, position, size],
  );

  return (
    <DialogPrimitive.Popup
      ref={panelRef}
      data-slot="floating-window"
      data-dragging={dragging ? "" : undefined}
      // The window itself, not its X, which Enter would press.
      initialFocus={panelRef}
      className="win-panel fixed top-0 left-0 z-50 text-popover-foreground text-sm outline-none"
      style={{ transform: `translate(${position.x}px, ${position.y}px)` }}
    >
      <div data-slot="floating-window-bar" className="win-bar" {...barHandlers}>
        <div className="flex min-w-0 items-center gap-2 text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0">
          {icon}
          <DialogTitle className="truncate text-[13px] text-foreground leading-4">
            {title}
          </DialogTitle>
        </div>
        <Grip />
        <DialogClose
          aria-label="Close"
          title="Close (Esc)"
          className="win-close outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden />
        </DialogClose>
      </div>
      <div className="min-h-0 overflow-y-auto px-6 pt-5 pb-7">{children}</div>
    </DialogPrimitive.Popup>
  );
}

/** Three dots in the middle of the bar, which say that it drags. */
function Grip() {
  return (
    <span
      aria-hidden
      className="win-grip pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
    >
      <span />
      <span />
      <span />
    </span>
  );
}

type BarHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
>;

/** A drag of the title bar: where the pointer and the window were when it began. */
interface Drag {
  readonly pointer: Point;
  readonly window: Point;
}

/**
 * Where the window is: over the content area until its bar is dragged, also while the area
 * changes size, and always wholly on the screen, also after the browser is resized.
 */
function useWindowPosition(
  panelRef: RefObject<HTMLElement | null>,
  contentArea: ContentArea,
): { position: Point; dragging: boolean; barHandlers: BarHandlers } {
  const [position, setPosition] = useState<Point>({ x: 0, y: 0 });
  const [drag, setDrag] = useState<Drag | undefined>(undefined);
  const moved = useRef(false);

  const place = useEffectEvent(() => {
    const panel = panelRef.current;
    if (panel === null) {
      return;
    }
    const size = panel.getBoundingClientRect();
    setPosition(
      moved.current
        ? keptOnScreen(position, size, screenSize())
        : openingPosition(contentArea.bounds(), offsetTopOf(panel), size, screenSize()),
    );
  });

  useLayoutEffect(() => {
    const listener = () => place();
    listener();
    window.addEventListener("resize", listener);
    const stopFollowingArea = contentArea.onResize(listener);
    return () => {
      window.removeEventListener("resize", listener);
      stopFollowingArea();
    };
  }, [contentArea]);

  function startDrag(event: PointerEvent<HTMLElement>): void {
    const onButton = event.target instanceof Element && event.target.closest("button") !== null;
    if (event.button !== 0 || onButton) {
      return;
    }
    // Keeps the moves coming when the pointer gets ahead of the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ pointer: { x: event.clientX, y: event.clientY }, window: position });
  }

  function moveWindow(event: PointerEvent<HTMLElement>): void {
    if (drag === undefined || panelRef.current === null) {
      return;
    }
    moved.current = true;
    const target = {
      x: drag.window.x + event.clientX - drag.pointer.x,
      y: drag.window.y + event.clientY - drag.pointer.y,
    };
    setPosition(keptOnScreen(target, panelRef.current.getBoundingClientRect(), screenSize()));
  }

  const endDrag = () => setDrag(undefined);

  return {
    position,
    dragging: drag !== undefined,
    barHandlers: {
      onPointerDown: startDrag,
      onPointerMove: moveWindow,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  };
}

/** The size of `ref`'s element, kept current as it changes. */
function useSize(ref: RefObject<HTMLElement | null>): Size | undefined {
  const [size, setSize] = useState<Size | undefined>(undefined);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) {
      return;
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((current) =>
        current?.width === width && current.height === height ? current : { width, height },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/** The screen without the page's scrollbar, which a window would slide under. */
function screenSize(): Size {
  const { clientWidth, clientHeight } = document.documentElement;
  return { width: clientWidth, height: clientHeight };
}

/** The `--win-offset-top` of a window, in px. */
function offsetTopOf(panel: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(panel).getPropertyValue("--win-offset-top")) || 0;
}
