import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { type Rect, sameRect } from "./window-position";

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
  /**
   * Calls `listener` whenever the area changes size, as when the sidebar collapses, until the
   * function it returns is called.
   */
  readonly onResize: (listener: () => void) => () => void;
}

const ContentAreaContext = createContext<ContentAreaHandle | null>(null);

/**
 * The part of the app beside the sidebar, where pages go. Floating windows open over its center
 * and dim the page, but not under them. The sidebar stays in use above the dim.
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
        {covered && <Backdrop clearRect={clearRect} />}
      </div>
    </ContentAreaContext>
  );
}

/**
 * The dim over the screen. It leaves `clearRect` out, with a window's rounded corners: the dim is
 * that box's shadow, which the screen cuts off at its edges.
 */
function Backdrop({ clearRect }: { clearRect: Rect | undefined }) {
  return (
    <div
      data-slot="content-backdrop"
      className={cn(
        "fixed inset-0 z-40 overflow-hidden",
        clearRect === undefined && "win-backdrop",
      )}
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
): Pick<ContentAreaHandle, "bounds" | "clearUnder" | "onResize"> {
  const area = useContext(ContentAreaContext);
  if (area === null) {
    throw new Error("useContentArea must be used within a ContentArea.");
  }
  useLayoutEffect(() => (covered ? area.cover() : undefined), [area, covered]);
  return area;
}
