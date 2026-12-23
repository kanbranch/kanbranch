import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { type Rect, sameRect } from "./window-position";

/** A window's own values for `--win-*` tokens, e.g. `{ "--win-width": "480px" }`. */
export type WindowTokens = Readonly<Record<`--win-${string}`, string>>;

interface ContentAreaHandle {
  /** Where the area is on the screen. It reaches past it when the page is long or scrolled. */
  readonly bounds: () => DOMRect;
  /** Dims the page and puts the area out of reach, until the function it returns is called. */
  readonly cover: () => () => void;
  /**
   * Leaves `rect`, a box on the screen such as a window's, out of the dim, until the function it
   * returns is called.
   */
  readonly clearUnder: (rect: Rect) => () => void;
  /** The box `clearUnder` leaves out of the dim, the open window's, if one is open. */
  readonly windowRect: () => Rect | undefined;
  /**
   * Gives the dim a window's own values for its tokens, such as `--win-backdrop-dim`, until the
   * function it returns is called.
   */
  readonly dimWith: (tokens: WindowTokens) => () => void;
  /**
   * Calls `listener` whenever the area or its bar changes size, as when the sidebar collapses,
   * until the function it returns is called.
   */
  readonly onResize: (listener: () => void) => () => void;
  /** Where the sidebar and the bar end on the screen, leaving the rest to the page. */
  readonly coveredEdges: () => CoveredEdges;
}

/** Where the sidebar and a page's bar end on the screen: the left and top of what they leave. */
export interface CoveredEdges {
  readonly left: number;
  readonly top: number;
}

const NOTHING_COVERED: CoveredEdges = { left: 0, top: 0 };

const ContentAreaContext = createContext<ContentAreaHandle | null>(null);

/** Where `ContentBar` puts what it is given, once the area is on the page. */
const BarSlotContext = createContext<HTMLElement | null>(null);

/**
 * The part of the app beside the sidebar, where pages go. Floating windows open over its center
 * and dim the page, but not under them. The sidebar stays in use above the dim, and so does a
 * page's `ContentBar`, whose height it gives pages as `--content-bar-height` (`h-below-bar`).
 * What spans the screen behind them finds where they end, on the screen, in
 * `--content-covered-left` and `--content-covered-top`. They change on every frame of the
 * sidebar's animation, making whatever inherits them recompute its styles: big parts of a page
 * that don't need them, such as a board's cards, set them to `initial`.
 */
export function ContentArea({ children }: { children: ReactNode }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const barSlotRef = useRef<HTMLElement | null>(null);
  const placeBarSlot = useCallback((element: HTMLElement | null) => {
    barSlotRef.current = element;
    setBarSlot(element);
  }, []);
  const barHeight = useHeight(barSlot);
  const barTokens: Readonly<Record<`--content-${string}`, string>> = {
    "--content-bar-height": `${barHeight}px`,
  };
  const [covers, setCovers] = useState(0);
  const [clearRect, setClearRect] = useState<Rect | undefined>(undefined);
  const clearRectRef = useRef<Rect | undefined>(undefined);
  const [dimTokens, setDimTokens] = useState<WindowTokens | undefined>(undefined);
  const handle = useMemo<ContentAreaHandle>(
    () => ({
      bounds: () => areaRef.current?.getBoundingClientRect() ?? new DOMRect(),
      cover: () => {
        setCovers((count) => count + 1);
        return () => setCovers((count) => count - 1);
      },
      clearUnder: (rect) => {
        clearRectRef.current = rect;
        setClearRect((current) => (sameRect(current, rect) ? current : rect));
        return () => {
          clearRectRef.current = undefined;
          setClearRect(undefined);
        };
      },
      windowRect: () => clearRectRef.current,
      dimWith: (tokens) => {
        setDimTokens(tokens);
        return () => setDimTokens(undefined);
      },
      onResize: (listener) => {
        const observer = new ResizeObserver(() => listener());
        for (const element of [areaRef.current, barSlotRef.current]) {
          if (element !== null) {
            observer.observe(element);
          }
        }
        return () => observer.disconnect();
      },
      coveredEdges: () => ({
        left: areaRef.current?.getBoundingClientRect().left ?? 0,
        top: barSlotRef.current?.getBoundingClientRect().bottom ?? 0,
      }),
    }),
    [],
  );
  const covered = covers > 0;

  // Written to the element, not rendered: they change on every frame of the sidebar's animation.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (area === null || barSlot === null) {
      return;
    }
    const write = () => {
      const edges = handle.coveredEdges();
      area.style.setProperty("--content-covered-left", `${edges.left}px`);
      area.style.setProperty("--content-covered-top", `${edges.top}px`);
    };
    write();
    return handle.onResize(write);
  }, [handle, barSlot]);

  return (
    <ContentAreaContext value={handle}>
      <BarSlotContext value={barSlot}>
        <div
          ref={areaRef}
          className="relative isolate flex min-w-0 flex-1 flex-col"
          style={{ ...barTokens }}
        >
          {/* Clicks go through it to the page, except on what a page puts there. */}
          <div
            ref={placeBarSlot}
            data-slot="content-bar"
            className="pointer-events-none sticky top-0 z-50 flow-root"
          />
          <div inert={covered} className="flex min-w-0 flex-1 flex-col">
            {children}
          </div>
          {covered && <Backdrop clearRect={clearRect} tokens={dimTokens} />}
        </div>
      </BarSlotContext>
    </ContentAreaContext>
  );
}

/**
 * Puts `children` in a bar at the top of the content area, which stays there as the page
 * scrolls. Unlike the rest of the page it stays in use above a window's dim, so it can change
 * what the window shows. Clicks go through the bar's empty sides: give what it holds
 * `pointer-events-auto`.
 */
export function ContentBar({ children }: { children: ReactNode }) {
  const slot = useContext(BarSlotContext);
  return slot === null ? null : createPortal(children, slot);
}

/** The height of `element`, kept current as it changes, or 0 without one. */
function useHeight(element: HTMLElement | null): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    if (element === null) {
      return;
    }
    const measure = () => setHeight(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return height;
}

/**
 * The dim over the screen. It leaves `clearRect` out, with a window's rounded corners: the dim is
 * that box's shadow, which the screen cuts off at its edges.
 */
function Backdrop({
  clearRect,
  tokens,
}: {
  clearRect: Rect | undefined;
  tokens: WindowTokens | undefined;
}) {
  return (
    <div
      data-slot="content-backdrop"
      className={cn(
        "fixed inset-0 z-40 overflow-hidden",
        clearRect === undefined && "win-backdrop",
      )}
      style={{ ...tokens }}
    >
      {clearRect && (
        <div
          data-slot="content-backdrop-hole"
          className="win-backdrop-hole absolute"
          style={{
            left: clearRect.x,
            top: clearRect.y,
            width: clearRect.width,
            height: clearRect.height,
          }}
        />
      )}
    </div>
  );
}

/**
 * The content area around the caller, covered while `covered` is true.
 *
 * @throws Error outside `ContentArea`.
 */
export function useContentArea(
  covered: boolean,
): Pick<ContentAreaHandle, "bounds" | "clearUnder" | "dimWith" | "onResize"> {
  const area = useContext(ContentAreaContext);
  if (area === null) {
    throw new Error("useContentArea must be used within a ContentArea.");
  }
  useLayoutEffect(() => (covered ? area.cover() : undefined), [area, covered]);
  return area;
}

/**
 * Returns a function telling where the sidebar and the page's bar end on the screen now, for code
 * that needs it now and then, such as when scrolling, without rendering again as they move.
 */
export function useReadCoveredEdges(): () => CoveredEdges {
  return useContext(ContentAreaContext)?.coveredEdges ?? nothingCovered;
}

function nothingCovered(): CoveredEdges {
  return NOTHING_COVERED;
}

/**
 * Returns a function telling where the window open over the content area is on the screen, if
 * one is, as it last reported it. Outside a ContentArea none is.
 */
export function useOpenWindowRect(): () => Rect | undefined {
  return useContext(ContentAreaContext)?.windowRect ?? noWindow;
}

function noWindow(): undefined {
  return undefined;
}

/**
 * For what spans the screen behind the sidebar and the page's bar, such as the tree: where they
 * end, kept current as they change size. Outside a ContentArea nothing covers the screen.
 *
 * They change on every frame of the sidebar's animation, rendering the caller again each time:
 * styles read `--content-covered-left` and `--content-covered-top` instead, code that only needs
 * them now and then `useReadCoveredEdges`, and what is slow to render takes them through
 * `useDeferredValue`.
 */
export function useCoveredEdges(): CoveredEdges {
  const area = useContext(ContentAreaContext);
  // Measured from the start once the area is on the page, so what renders first with them, such
  // as the tree's first fit, already keeps clear of the sidebar.
  const [edges, setEdges] = useState(() => area?.coveredEdges() ?? NOTHING_COVERED);
  useLayoutEffect(() => {
    if (area === null) {
      return;
    }
    const measure = () =>
      setEdges((current) => {
        const next = area.coveredEdges();
        return next.left === current.left && next.top === current.top ? current : next;
      });
    measure();
    return area.onResize(measure);
  }, [area]);
  return edges;
}
