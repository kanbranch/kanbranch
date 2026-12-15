import {
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

interface ContentAreaHandle {
  /** Where the area is on the screen. It reaches past it when the page is long or scrolled. */
  readonly bounds: () => DOMRect;
  /** Dims the area and puts it out of reach, until the function it returns is called. */
  readonly cover: () => () => void;
  /**
   * Calls `listener` whenever the area changes size, as when the sidebar collapses, until the
   * function it returns is called.
   */
  readonly onResize: (listener: () => void) => () => void;
}

const ContentAreaContext = createContext<ContentAreaHandle | null>(null);

/**
 * The part of the app beside the sidebar, where pages go. Floating windows open over its center
 * and dim it, while the sidebar stays in use.
 */
export function ContentArea({ children }: { children: ReactNode }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [covers, setCovers] = useState(0);
  const handle = useMemo<ContentAreaHandle>(
    () => ({
      bounds: () => areaRef.current?.getBoundingClientRect() ?? new DOMRect(),
      cover: () => {
        setCovers((count) => count + 1);
        return () => setCovers((count) => count - 1);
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
        {covered && (
          <div data-slot="content-backdrop" className="win-backdrop absolute inset-0 z-40" />
        )}
      </div>
    </ContentAreaContext>
  );
}

/**
 * The content area around the caller, covered while `covered` is true.
 *
 * @throws Error outside `ContentArea`.
 */
export function useContentArea(covered: boolean): Pick<ContentAreaHandle, "bounds" | "onResize"> {
  const area = useContext(ContentAreaContext);
  if (area === null) {
    throw new Error("useContentArea must be used within a ContentArea.");
  }
  useLayoutEffect(() => (covered ? area.cover() : undefined), [area, covered]);
  return area;
}
