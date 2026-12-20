import type { Board, Workspace } from "@kanbranch/api-client";
import type { ListStorageKeys } from "@/components/arranged-list";
import { ACCOUNT } from "@/preferences/preferences";

/** Where the viewer's workspaces keep how they are arranged, on the home page and the sidebar. */
export const WORKSPACE_LIST_KEYS: ListStorageKeys = {
  sort: "kanbranch-home-sort",
  view: "kanbranch-home-view",
  order: { owner: ACCOUNT, name: "workspace-order", browserKey: "kanbranch-home-order" },
  pinned: { owner: ACCOUNT, name: "pinned-workspaces", browserKey: "kanbranch-home-pinned" },
};

/**
 * The workspaces whose name, or one of whose boards' names, holds `query`, ignoring case. An
 * empty query keeps them all; boards not loaded yet match nothing.
 */
export function filterWorkspaces(
  workspaces: readonly Workspace[],
  boardsOf: (workspaceId: string) => readonly Pick<Board, "name">[] | undefined,
  query: string,
): Workspace[] {
  const wanted = query.trim().toLocaleLowerCase();
  if (wanted === "") {
    return [...workspaces];
  }
  const matches = (name: string) => name.toLocaleLowerCase().includes(wanted);
  return workspaces.filter(
    (workspace) =>
      matches(workspace.name) || (boardsOf(workspace.id) ?? []).some(({ name }) => matches(name)),
  );
}
