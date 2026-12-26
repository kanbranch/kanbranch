import type { QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { changePreference, preferenceNow, usePreference } from "@/preferences/use-preference";
import { type OwnTree, ownTreeFromStorage, ownTreePreference, storedOwnTree } from "./own-tree";

/** The groups of the viewer's own arrangement of the tree of `boardId`, and a change of them. */
export function useOwnTree(boardId: string): [OwnTree, (ownTree: OwnTree) => void] {
  const [stored, setStored] = usePreference(
    ownTreePreference(boardId),
    (kept) => kept,
    (value) => value ?? "",
  );
  // The same object until it changes, as the tree renders often.
  const ownTree = useMemo(() => ownTreeFromStorage(stored), [stored]);
  return [ownTree, (next) => setStored(storedOwnTree(next))];
}

/** The same now, for code outside React. */
export function ownTreeNow(queryClient: QueryClient, boardId: string): OwnTree {
  return ownTreeFromStorage(preferenceNow(queryClient, ownTreePreference(boardId)));
}

/**
 * Changes them, for code outside React, such as undo.
 *
 * @throws ApiError if the API refuses to keep them.
 */
export function changeOwnTree(
  queryClient: QueryClient,
  boardId: string,
  ownTree: OwnTree,
): Promise<void> {
  return changePreference(queryClient, ownTreePreference(boardId), storedOwnTree(ownTree));
}
