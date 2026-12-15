import { PointerActivationConstraints } from "@dnd-kit/dom";
import { DragDropProvider, type DragEndEvent, KeyboardSensor, PointerSensor } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { useQueries, useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { Button } from "@/components/ui/button";
import { useStoredValue } from "@/components/use-stored-value";
import { useAppWindows } from "@/layout/app-windows";
import { cn } from "@/lib/utils";
import { WorkspaceCard } from "./workspace-card";
import { SortMenu, VIEWS, type View, ViewToggle, WorkspaceSearch } from "./workspace-controls";
import {
  filterWorkspaces,
  idsFromStorage,
  orderAfterDrag,
  pinnedFirst,
  sortFromStorage,
  sortWorkspaces,
  storedIds,
  storedSort,
  type WorkspaceSort,
} from "./workspace-list";

/** Whether the page sits on a panel of glass: `home-panel` in index.css. */
const PANEL: "on" | "off" = "off";

const SORT_STORAGE_KEY = "kanbranch-home-sort";
const VIEW_STORAGE_KEY = "kanbranch-home-view";
const ORDER_STORAGE_KEY = "kanbranch-home-order";
const PINNED_STORAGE_KEY = "kanbranch-home-pinned";

/**
 * Cards are mostly links, so links start a drag here, once the pointer moves; a press that stays
 * in place still follows them. Touch has to hold first, or the page couldn't scroll.
 */
const DRAG_SENSORS = [
  PointerSensor.configure({
    activatorElements: (source) => [source.element],
    preventActivation: ({ target }, { handle }) => {
      const button = target instanceof Element ? target.closest("button") : null;
      return button !== null && button !== handle;
    },
    activationConstraints: ({ pointerType }) => [
      pointerType === "touch"
        ? new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })
        : new PointerActivationConstraints.Distance({ value: 5 }),
    ],
  }),
  KeyboardSensor,
];

function viewFromStorage(stored: string | null): View {
  return VIEWS.find((view) => view === stored) ?? "grid";
}

/**
 * Every workspace of the viewer, each with its boards, as a grid or a list. They can be searched
 * by their names or their boards', with `query` kept in the URL, and sorted. Pinned ones come
 * first, and dragging one switches to the viewer's own order. This browser remembers the order,
 * the pins and the view.
 */
export function HomePage({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const workspaces = useQuery(workspacesQuery());
  const boards = useQueries({
    queries: (workspaces.data?.items ?? []).map(({ id }) => workspaceBoardsQuery(id)),
  });
  const [sort, setSort] = useStoredValue(SORT_STORAGE_KEY, sortFromStorage, storedSort);
  const [view, setView] = useStoredValue(VIEW_STORAGE_KEY, viewFromStorage, String);
  const [manualOrder, setManualOrder] = useStoredValue(
    ORDER_STORAGE_KEY,
    idsFromStorage,
    storedIds,
  );
  const [pinned, setPinned] = useStoredValue(PINNED_STORAGE_KEY, idsFromStorage, storedIds);
  const windows = useAppWindows();

  if (workspaces.isError) {
    return <ErrorMessage title="Could not load your workspaces." error={workspaces.error} />;
  }
  if (workspaces.isPending) {
    return <p className="p-6 text-muted-foreground">Loading workspaces...</p>;
  }
  const { items } = workspaces.data;
  const boardsById = new Map(items.map(({ id }, index) => [id, boards[index]?.data?.items]));
  const sorted = pinnedFirst(sortWorkspaces(items, sort, manualOrder), pinned);
  const shown = filterWorkspaces(sorted, (id) => boardsById.get(id), query);
  const sortedIds = sorted.map(({ id }) => id);

  function changeSort(next: WorkspaceSort): void {
    if (next.key === "manual" && manualOrder.length === 0) {
      // Nothing was dragged yet: the viewer's own order starts as what is on the page.
      setManualOrder(sortedIds);
    }
    setSort(next);
  }

  function changePinned(id: string, pin: boolean): void {
    const others = pinned.filter((pinnedId) => pinnedId !== id);
    setPinned(pin ? [...others, id] : others);
  }

  function drop({ canceled, operation: { source } }: DragEndEvent): void {
    if (canceled || !isSortable(source) || source.index === source.initialIndex) {
      return;
    }
    const shownIds = shown.map(({ id }) => id);
    setManualOrder(orderAfterDrag(sortedIds, shownIds, source.initialIndex, source.index));
    setSort({ ...sort, key: "manual" });
  }

  return (
    <main className="px-4 pb-6">
      <div
        data-panel={PANEL}
        className="home-panel @container mx-auto mt-6 flex max-w-(--home-max-width) flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 className="font-bold text-2xl/8 tracking-[-0.01em]">Workspaces</h1>
          <div className="flex flex-wrap items-center gap-2">
            {items.length > 0 && (
              <>
                <WorkspaceSearch query={query} onQueryChange={onQueryChange} />
                <SortMenu sort={sort} onSortChange={changeSort} />
                <ViewToggle view={view} onViewChange={setView} />
              </>
            )}
            <Button
              aria-haspopup="dialog"
              aria-expanded={windows.open === "new-workspace"}
              className="h-[30px] rounded-md text-[13px]"
              onClick={() => windows.show("new-workspace")}
            >
              <PlusIcon data-icon="inline-start" aria-hidden />
              New workspace
            </Button>
          </div>
        </div>
        <hr className="border-(--home-divider)" />
        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            A workspace holds boards, and the people and agents who work on them. Start with one.
          </p>
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground text-sm">
            No workspaces match “{query.trim()}”.
          </p>
        ) : (
          <DragDropProvider sensors={DRAG_SENSORS} onDragEnd={drop}>
            <ul
              aria-label="Workspaces"
              data-view={view}
              // The row left empty after the last is deliberate: the page doesn't end at a card.
              className={cn(
                "grid after:col-span-full after:content-['']",
                view === "grid"
                  ? "auto-rows-[minmax(96px,auto)] grid-cols-1 gap-4 @md:grid-cols-2 @2xl:grid-cols-3"
                  : "auto-rows-[minmax(56px,auto)] gap-2",
              )}
            >
              {shown.map((workspace, index) => (
                <WorkspaceCard
                  key={workspace.id}
                  workspace={workspace}
                  view={view}
                  index={index}
                  pinned={pinned.includes(workspace.id)}
                  onPinnedChange={(pin) => changePinned(workspace.id, pin)}
                />
              ))}
            </ul>
          </DragDropProvider>
        )}
      </div>
    </main>
  );
}
