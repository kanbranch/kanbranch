import type { Board, Workspace } from "@kanbranch/api-client";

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
