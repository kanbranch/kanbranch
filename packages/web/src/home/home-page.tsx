import { useQueries, useQuery } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { workspaceBoardsQuery, workspacesQuery } from "@/api/queries";
import { ArrangedList, useListArrangement } from "@/components/arranged-list";
import { ErrorMessage } from "@/components/error-message";
import { SortMenu, ViewToggle } from "@/components/list-controls";
import { SearchToggle } from "@/components/search-toggle";
import { Button } from "@/components/ui/button";
import { useAppWindows } from "@/layout/app-windows";
import { WorkspaceCard } from "./workspace-card";
import { filterWorkspaces } from "./workspace-list";

/** Whether the page sits on a panel of glass: `home-panel` in index.css. */
const PANEL: "on" | "off" = "off";

const STORAGE_KEYS = {
  sort: "kanbranch-home-sort",
  view: "kanbranch-home-view",
  order: "kanbranch-home-order",
  pinned: "kanbranch-home-pinned",
};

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
  const items = workspaces.data?.items ?? [];
  const arrangement = useListArrangement(items, STORAGE_KEYS);
  const windows = useAppWindows();

  if (workspaces.isError) {
    return <ErrorMessage title="Could not load your workspaces." error={workspaces.error} />;
  }
  if (workspaces.isPending) {
    return <p className="p-6 text-muted-foreground">Loading workspaces...</p>;
  }
  const boardsById = new Map(items.map(({ id }, index) => [id, boards[index]?.data?.items]));
  const shown = filterWorkspaces(arrangement.arranged, (id) => boardsById.get(id), query);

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
                <SearchToggle
                  label="Search workspaces"
                  query={query}
                  onQueryChange={onQueryChange}
                />
                <SortMenu sort={arrangement.sort} onSortChange={arrangement.changeSort} />
                <ViewToggle view={arrangement.view} onViewChange={arrangement.changeView} />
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
          <ArrangedList
            label="Workspaces"
            view={arrangement.view}
            gridRows="auto-rows-[minmax(96px,auto)]"
            itemName={(id) => `workspace "${items.find((item) => item.id === id)?.name ?? ""}"`}
            onMove={(from, to) => arrangement.move(shown, from, to)}
          >
            {shown.map((workspace, index) => (
              <WorkspaceCard
                key={workspace.id}
                workspace={workspace}
                view={arrangement.view}
                index={index}
                pinned={arrangement.isPinned(workspace.id)}
                onPinnedChange={(pin) => arrangement.changePinned(workspace.id, pin)}
              />
            ))}
          </ArrangedList>
        )}
      </div>
    </main>
  );
}
