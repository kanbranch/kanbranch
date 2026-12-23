import type { QueryClient } from "@tanstack/react-query";
import { changePreference, preferenceNow, usePreference } from "@/preferences/use-preference";
import {
  arrangementFromStorage,
  storedArrangement,
  type TreeArrangement,
  treeArrangementPreference,
} from "./tree-arrangement";

/** How the viewer arranges the tree of `boardId`, which their account keeps, and a change of it. */
export function useTreeArrangement(
  boardId: string,
): [TreeArrangement, (arrangement: TreeArrangement) => void] {
  return usePreference(
    treeArrangementPreference(boardId),
    arrangementFromStorage,
    storedArrangement,
  );
}

/** How the viewer arranges the tree of `boardId` now, for code outside React. */
export function arrangementNow(queryClient: QueryClient, boardId: string): TreeArrangement {
  return arrangementFromStorage(preferenceNow(queryClient, treeArrangementPreference(boardId)));
}

/**
 * Arranges the tree of `boardId` as `arrangement` says, for code outside React, such as undo.
 *
 * @throws ApiError if the API refuses to keep it.
 */
export function changeArrangement(
  queryClient: QueryClient,
  boardId: string,
  arrangement: TreeArrangement,
): Promise<void> {
  return changePreference(
    queryClient,
    treeArrangementPreference(boardId),
    storedArrangement(arrangement),
  );
}
