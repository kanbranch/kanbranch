import type { BoardDetail, Column } from "@kanbranch/api-client";
import type { QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { preferenceNow, usePreference } from "@/preferences/use-preference";
import { hiddenCardLookNow } from "@/settings/tree-hidden-cards";
import {
  hiddenColumnIdsOf,
  hiddenColumnsPreference,
  hiddenOf,
  leftOutColumns,
  storedHiddenColumns,
} from "./hidden-columns";

/**
 * Those of `columns`, the columns of board `boardId`, whose cards the viewer hides in its tree,
 * which their account keeps, and a change of them.
 */
export function useHiddenColumns(
  boardId: string,
  columns: readonly Column[],
): [ReadonlySet<string>, (ids: ReadonlySet<string>) => void] {
  const [stored, store] = usePreference(
    hiddenColumnsPreference(boardId),
    (kept) => kept,
    (kept: string | null) => kept ?? storedHiddenColumns([]),
  );
  const hidden = useMemo(() => hiddenOf(columns, hiddenColumnIdsOf(stored)), [columns, stored]);
  return [hidden, (ids) => store(storedHiddenColumns(ids))];
}

/** The columns whose cards the tree of `board` leaves out altogether now, for code outside React. */
export function leftOutColumnsNow(
  queryClient: QueryClient,
  board: BoardDetail,
): ReadonlySet<string> {
  const stored = preferenceNow(queryClient, hiddenColumnsPreference(board.id));
  return leftOutColumns({
    ids: hiddenOf(board.columns, hiddenColumnIdsOf(stored)),
    look: hiddenCardLookNow(queryClient),
  });
}
