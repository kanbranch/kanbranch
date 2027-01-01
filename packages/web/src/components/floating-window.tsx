import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import {
  type HTMLAttributes,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Dialog, DialogClose, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useContentArea, type WindowTokens } from "./content-area";
import {
  keptOnScreen,
  maximizedRect,
  openingPosition,
  type Point,
  type Rect,
  resizedRect,
  type Side,
  type Size,
} from "./window-position";

type ContentArea = ReturnType<typeof useContentArea>;

/** What a window focuses when it opens. Other controls hide inputs of their own. */
const TEXT_FIELD = '[data-slot="input"], [data-slot="textarea"]';

/** What a press on the title bar uses instead of dragging the window. */
const CONTROL = "button, a, input, select, textarea";

/** The buttons at the end of the title bar. */
const BAR_BUTTON = "win-button outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface WindowProps {
  /** Its name, or controls that show and change it, such as a field to rename what it shows. */
  title: ReactNode;
  /** Drawn before the title, e.g. `<SettingsIcon />`. */
  icon: ReactNode;
  /**
   * This window's own values for `--win-*` tokens, e.g. `{ "--win-width": "480px" }`, its dim's
   * too. Keep the same object between renders, such as a module's constant.
   */
  tokens?: WindowTokens;
  /** A row under the title bar that stays as the content scrolls, e.g. tabs. */
  toolbar?: ReactNode;
  /** A row under the content that stays as it scrolls, e.g. a form's buttons. */
  footer?: ReactNode;
  /** Whether its viewer can drag its edges and corners, or maximize it. On by default. */
  resizable?: boolean;
  /**
   * Whether it is maximized until its viewer chooses otherwise, for windows that need the room,
   * e.g. on phones. Off by default. Only for resizable windows.
   */
  maximizedByDefault?: boolean;
  /**
   * Whether its first text field gets the focus when it opens, for windows people open to type
   * in. On by default; off, the window itself gets it.
   */
  focusesField?: boolean;
  children: ReactNode;
}

/**
 * A window of clear glass over the page, for every pop-up that isn't a question to answer first.
 * It opens over the content area, which it dims around it but not under it, so the glass stays
 * clear. Its title bar drags it anywhere on the screen, and unless `resizable` is off its edges
 * change its size and a button maximizes it, over all of the content area, or takes it back. The
 * sidebar stays in use, and the window stays open while the page behind changes. Only its X or
 * Escape closes it, and it opens in its first place and size again.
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
  tokens,
  toolbar,
  footer,
  resizable = true,
  maximizedByDefault = false,
  focusesField = true,
  children,
  contentArea,
}: WindowProps & { contentArea: ContentArea }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [chosenMaximized, setChosenMaximized] = useState<boolean | undefined>(undefined);
  const maximized = resizable && (chosenMaximized ?? maximizedByDefault);
  const { box, moving, dragHandlers, resizeBy } = useWindowBox(panelRef, contentArea, maximized);
  const position = maximized ? box.maximizedRect : box.position;
  const chosenSize = maximized ? sizeOf(box.maximizedRect) : box.size;
  const areaToken = box.areaWidth === undefined ? {} : { "--win-area-width": `${box.areaWidth}px` };
  const size = useSize(panelRef);
  useLayoutEffect(
    () => (size === undefined ? undefined : contentArea.clearUnder({ ...position, ...size })),
    [contentArea, position, size],
  );
  useLayoutEffect(
    () => (tokens === undefined ? undefined : contentArea.dimWith(tokens)),
    [contentArea, tokens],
  );

  return (
    <DialogPrimitive.Popup
      ref={panelRef}
      data-slot="floating-window"
      data-dragging={moving ? "" : undefined}
      data-maximized={maximized ? "" : undefined}
      data-resized={resizedDirections(chosenSize)}
      // Its first text field, or the window itself; never its X, which Enter would press.
      initialFocus={() =>
        (focusesField ? panelRef.current?.querySelector<HTMLElement>(TEXT_FIELD) : null) ??
        panelRef.current
      }
      className="win-panel fixed top-0 left-0 z-50 text-popover-foreground text-sm outline-none"
      style={{
        ...tokens,
        ...areaToken,
        ...chosenSize,
        transform: `translate(${position.x}px, ${position.y}px)`,
      }}
    >
      <div
        data-slot="floating-window-bar"
        className="win-bar"
        {...(maximized ? undefined : dragHandlers())}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground [&>svg]:size-3.5 [&>svg]:shrink-0">
          {icon}
          <DialogTitle className="min-w-0 flex-1 truncate text-[13px] text-foreground leading-4">
            {title}
          </DialogTitle>
        </div>
        {!maximized && <Grip />}
        {resizable && (
          <MaximizeButton maximized={maximized} onToggle={() => setChosenMaximized(!maximized)} />
        )}
        <DialogClose aria-label="Close" title="Close (Esc)" className={BAR_BUTTON}>
          <XIcon aria-hidden />
        </DialogClose>
      </div>
      {toolbar !== undefined && (
        <div data-slot="floating-window-toolbar" className="shrink-0 px-6 pt-4">
          {toolbar}
        </div>
      )}
      <div
        className={cn(
          "win-content min-h-0 flex-1 overflow-y-auto px-6 pt-5",
          footer === undefined ? "pb-7" : "pb-5",
        )}
      >
        {children}
      </div>
      {footer !== undefined && (
        <div
          data-slot="floating-window-footer"
          className="flex shrink-0 items-center justify-end gap-2 border-(--win-divider) border-t px-6 py-4"
        >
          {footer}
        </div>
      )}
      {resizable && !maximized && (
        <ResizeHandles dragHandlers={dragHandlers} onResizeBy={resizeBy} />
      )}
    </DialogPrimitive.Popup>
  );
}

/** Maximizes the window, or gives it back the place and size it had. */
function MaximizeButton({ maximized, onToggle }: { maximized: boolean; onToggle: () => void }) {
  const label = maximized ? "Restore size" : "Maximize";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={BAR_BUTTON}
      onClick={onToggle}
    >
      {maximized ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
    </button>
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

/** The edges and corners only a pointer drags. The last ones lie over the others. */
const POINTER_SIDES: readonly { name: string; side: Side }[] = [
  { name: "top", side: { x: 0, y: -1 } },
  { name: "right", side: { x: 1, y: 0 } },
  { name: "bottom", side: { x: 0, y: 1 } },
  { name: "left", side: { x: -1, y: 0 } },
  { name: "top left", side: { x: -1, y: -1 } },
  { name: "top right", side: { x: 1, y: -1 } },
  { name: "bottom left", side: { x: -1, y: 1 } },
];
const BOTTOM_RIGHT: Side = { x: 1, y: 1 };

/** How far each press of an arrow key moves an edge, in px. */
const KEY_STEP = 16;
const KEY_MOVES: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -KEY_STEP, y: 0 },
  ArrowRight: { x: KEY_STEP, y: 0 },
  ArrowUp: { x: 0, y: -KEY_STEP },
  ArrowDown: { x: 0, y: KEY_STEP },
};

/**
 * What changes the size of a window: its edges and corners. The bottom right corner is a button,
 * so that the arrow keys do it too.
 */
function ResizeHandles({
  dragHandlers,
  onResizeBy,
}: {
  dragHandlers: (side: Side) => DragHandlers;
  onResizeBy: (by: Point) => void;
}) {
  function onKeyDown(event: KeyboardEvent): void {
    const by = KEY_MOVES[event.key];
    if (by !== undefined) {
      event.preventDefault();
      onResizeBy(by);
    }
  }

  return (
    <>
      {POINTER_SIDES.map(({ name, side }) => (
        <div
          key={name}
          aria-hidden
          data-side={name}
          className="win-resize"
          {...dragHandlers(side)}
        />
      ))}
      <button
        type="button"
        aria-label="Resize with the arrow keys"
        data-side="bottom right"
        className="win-resize rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        onKeyDown={onKeyDown}
        {...dragHandlers(BOTTOM_RIGHT)}
      />
    </>
  );
}

type DragHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
>;

/** A drag of the title bar or of an edge: where the pointer and the window were when it began. */
interface Drag {
  readonly pointer: Point;
  readonly window: Rect;
  /** The edges it moves, or undefined when it moves the whole window. */
  readonly side: Side | undefined;
}

/** The size of a window nobody resized, which its styles and content give it. */
const NATURAL_SIZE: Partial<Size> = {};

interface WindowBox {
  /** Where it is unless maximized. */
  readonly position: Point;
  /** What its viewer chose, in each direction they resized it. */
  readonly size: Partial<Size>;
  /** Whether its viewer moved or resized it, so it no longer follows the content area. */
  readonly placed: boolean;
  /** The content area's width, which a window that wasn't resized stays within. */
  readonly areaWidth: number | undefined;
  /** Where it goes when maximized. */
  readonly maximizedRect: Rect;
}

/**
 * Where the window is and how large. It stays over the content area until it is dragged or
 * resized, also while the area changes size, and always wholly on the screen, also after the
 * browser or its own content changes size. While `maximized` it covers the area instead, and
 * keeps the place and size it had for afterwards.
 */
function useWindowBox(
  panelRef: RefObject<HTMLElement | null>,
  contentArea: ContentArea,
  maximized: boolean,
): {
  box: WindowBox;
  /** Whether its bar is being dragged. */
  moving: boolean;
  /** What makes an element drag the edges on `side`, or the whole window without one. */
  dragHandlers: (side?: Side) => DragHandlers;
  /** Moves its right or bottom edge. */
  resizeBy: (by: Point) => void;
} {
  const [box, setBox] = useState<WindowBox>({
    position: { x: 0, y: 0 },
    size: NATURAL_SIZE,
    placed: false,
    areaWidth: undefined,
    maximizedRect: { x: 0, y: 0, width: 0, height: 0 },
  });
  const [drag, setDrag] = useState<Drag | undefined>(undefined);

  useLayoutEffect(() => {
    const listener = () => {
      const panel = panelRef.current;
      if (panel === null) {
        return;
      }
      const { width, height } = panel.getBoundingClientRect();
      const offsetTop = pxToken(panel, "--win-offset-top");
      const area = contentArea.bounds();
      const around = {
        areaWidth: area.width || undefined,
        maximizedRect: maximizedRect(
          area,
          pxToken(panel, "--win-maximized-inset"),
          screenSize(panel),
        ),
      };
      setBox((current) => {
        if (maximized) {
          return { ...current, ...around };
        }
        // The latest choice may not be on the screen yet, so what is measured can be behind it.
        const size = { width, height, ...current.size };
        const position = current.placed
          ? keptOnScreen(current.position, size, screenSize(panel))
          : openingPosition(area, offsetTop, size, screenSize(panel));
        return { ...current, ...around, position };
      });
    };
    listener();
    window.addEventListener("resize", listener);
    const stopFollowingArea = contentArea.onResize(listener);
    const observer = new ResizeObserver(listener);
    if (panelRef.current !== null) {
      observer.observe(panelRef.current);
    }
    return () => {
      window.removeEventListener("resize", listener);
      stopFollowingArea();
      observer.disconnect();
    };
  }, [contentArea, panelRef, maximized]);

  function startDrag(event: PointerEvent<HTMLElement>, side: Side | undefined): void {
    const panel = panelRef.current;
    const control = event.target instanceof Element ? event.target.closest(CONTROL) : null;
    const onOtherControl = control !== null && control !== event.currentTarget;
    if (panel === null || event.button !== 0 || onOtherControl) {
      return;
    }
    // Keeps the moves coming when the pointer gets ahead of the window.
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      pointer: { x: event.clientX, y: event.clientY },
      window: rectOf(panel, box.position),
      side,
    });
  }

  function moveDrag(event: PointerEvent<HTMLElement>): void {
    const panel = panelRef.current;
    if (drag === undefined || panel === null) {
      return;
    }
    const by = { x: event.clientX - drag.pointer.x, y: event.clientY - drag.pointer.y };
    if (drag.side !== undefined) {
      resize(drag.window, drag.side, by);
      return;
    }
    const target = { x: drag.window.x + by.x, y: drag.window.y + by.y };
    const position = keptOnScreen(target, drag.window, screenSize(panel));
    setBox((current) => ({ ...current, position, placed: true }));
  }

  /** Moves the edges of `from` on `side`. A direction it leaves alone keeps its natural size. */
  function resize(from: Rect, side: Side, by: Point): void {
    const panel = panelRef.current;
    if (panel === null) {
      return;
    }
    const { x, y, width, height } = resizedRect(
      from,
      side,
      by,
      minSizeOf(panel),
      screenSize(panel),
    );
    setBox((current) => ({
      ...current,
      position: {
        x: side.x === 0 ? current.position.x : x,
        y: side.y === 0 ? current.position.y : y,
      },
      size: { ...current.size, ...(side.x !== 0 && { width }), ...(side.y !== 0 && { height }) },
      placed: true,
    }));
  }

  function resizeBy(by: Point): void {
    if (panelRef.current !== null) {
      const side: Side = { x: by.x === 0 ? 0 : 1, y: by.y === 0 ? 0 : 1 };
      resize(rectOf(panelRef.current, box.position), side, by);
    }
  }

  const endDrag = () => setDrag(undefined);

  return {
    box,
    moving: drag !== undefined && drag.side === undefined,
    dragHandlers: (side) => ({
      onPointerDown: (event) => startDrag(event, side),
      onPointerMove: moveDrag,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    }),
    resizeBy,
  };
}

/**
 * The directions its viewer resized a window in, "width", "height" or both, which its
 * `data-resized` names, e.g. so that a field takes the room it was given. Undefined for neither.
 */
function resizedDirections(size: Partial<Size>): string | undefined {
  const directions = [
    size.width !== undefined && "width",
    size.height !== undefined && "height",
  ].filter((direction) => direction !== false);
  return directions.length === 0 ? undefined : directions.join(" ");
}

/** The size of `ref`'s element, kept current as it changes. */
function useSize(ref: RefObject<HTMLElement | null>): Size | undefined {
  const [size, setSize] = useState<Size | undefined>(undefined);

  const measure = useEffectEvent(() => {
    if (ref.current === null) {
      return;
    }
    const { width, height } = ref.current.getBoundingClientRect();
    setSize((current) =>
      current?.width === width && current.height === height ? current : { width, height },
    );
  });

  // After each render, as the observer only tells once the new size is on the screen.
  useLayoutEffect(() => measure());

  useLayoutEffect(() => {
    if (ref.current === null) {
      return;
    }
    const observer = new ResizeObserver(() => measure());
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}

/**
 * The screen `panel` has: without the page's scrollbar, which it would slide under, and the bar
 * at the foot of phones, which it would cover.
 */
function screenSize(panel: HTMLElement): Size {
  const { clientWidth, clientHeight } = document.documentElement;
  return { width: clientWidth, height: clientHeight - pxToken(panel, "--foot-bar-height") };
}

function sizeOf({ width, height }: Rect): Size {
  return { width, height };
}

/** The box of a window at `position`, with the size it has on the screen. */
function rectOf(panel: HTMLElement, position: Point): Rect {
  const { width, height } = panel.getBoundingClientRect();
  return { ...position, width, height };
}

/** The smallest size a window can be given. */
function minSizeOf(panel: HTMLElement): Size {
  return {
    width: pxToken(panel, "--win-min-width"),
    height: pxToken(panel, "--win-min-height"),
  };
}

/** What a token says on a window, in px. */
function pxToken(panel: HTMLElement, name: `--win-${string}` | "--foot-bar-height"): number {
  return Number.parseFloat(getComputedStyle(panel).getPropertyValue(name)) || 0;
}
