import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { type Point, type Rect, relativeRect, sameRect } from "./window-position";

interface ContentAreaHandle {
  /** Where the area is on the screen. It reaches past it when the page is long or scrolled. */
  readonly bounds: () => DOMRect;
  /** Dims the area and puts it out of reach, until the function it returns is called. */
  readonly cover: () => () => void;
  /**
   * Leaves `rect`, a box on the screen such as a window's, out of the dim, until the function it
   * returns is called.
   */
  readonly clearUnder: (rect: Rect) => () => void;
  /**
   * Calls `listener` whenever the area changes size, as when the sidebar collapses, until the
   * function it returns is called.
   */
  readonly onResize: (listener: () => void) => () => void;
}

const ContentAreaContext = createContext<ContentAreaHandle | null>(null);

/**
 * The part of the app beside the sidebar, where pages go. Floating windows open over its center
 * and dim it, but not under them, while the sidebar stays in use.
 */
export function ContentArea({ children }: { children: ReactNode }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [covers, setCovers] = useState(0);
  const [clearRect, setClearRect] = useState<Rect | undefined>(undefined);
  const handle = useMemo<ContentAreaHandle>(
    () => ({
      bounds: () => areaRef.current?.getBoundingClientRect() ?? new DOMRect(),
      cover: () => {
        setCovers((count) => count + 1);
        return () => setCovers((count) => count - 1);
      },
      clearUnder: (rect) => {
        setClearRect((current) => (sameRect(current, rect) ? current : rect));
        return () => setClearRect(undefined);
      },
      onResize: (listener) => {
        const observer = new ResizeObserver(() => listener());
        if (areaRef.current !== null) {
          observer.observe(areaRef.current);
        }
        return () => observer.disconnect();
      },
    }),
    [],
  );
  const covered = covers > 0;

  return (
    <ContentAreaContext value={handle}>
      <div ref={areaRef} className="relative isolate flex min-w-0 flex-1 flex-col">
        <div inert={covered} className="flex min-w-0 flex-1 flex-col">
          {children}
        </div>
        {covered && <Backdrop areaRef={areaRef} clearRect={clearRect} />}
      </div>
    </ContentAreaContext>
  );
}

/**
 * The dim over the area. It leaves `clearRect` out, with a window's rounded corners: the dim is
 * that box's shadow, which the area cuts off at its edges.
 */
function Backdrop({
  areaRef,
  clearRect,
}: {
  areaRef: RefObject<HTMLElement | null>;
  clearRect: Rect | undefined;
}) {
  const origin = useScreenOrigin(areaRef);
  const hole = clearRect && origin && relativeRect(clearRect, origin);

  return (
    <div
      data-slot="content-backdrop"
      className={cn("absolute inset-0 z-40 overflow-hidden", hole === undefined && "win-backdrop")}
    >
      {hole && (
        <div
          data-slot="content-backdrop-hole"
          className="win-backdrop-hole absolute"
          style={{ left: hole.x, top: hole.y, width: hole.width, height: hole.height }}
        />
      )}
    </div>
  );
}

/**
 * Where the top left corner of `ref`'s element is on the screen, kept current as it changes size,
 * the page scrolls or the browser resizes.
 */
function useScreenOrigin(ref: RefObject<HTMLElement | null>): Point | undefined {
  const [origin, setOrigin] = useState<Point | undefined>(undefined);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) {
      return;
    }
    const measure = () => {
      const { x, y } = element.getBoundingClientRect();
      setOrigin((current) => (current?.x === x && current.y === y ? current : { x, y }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [ref]);

  return origin;
}

/**
 * The content area around the caller, covered while `covered` is true.
 *
 * @throws Error outside `ContentArea`.
 */
export function useContentArea(
  covered: boolean,
): Pick<ContentAreaHandle, "bounds" | "clearUnder" | "onResize"> {
  const area = useContext(ContentAreaContext);
  if (area === null) {
    throw new Error("useContentArea must be used within a ContentArea.");
  }
  useLayoutEffect(() => (covered ? area.cover() : undefined), [area, covered]);
  return area;
}
