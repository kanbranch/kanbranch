import { ensureOk, type SavedTree, type TreeGroup, unwrap } from "@kanbranch/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { savedTreesQuery } from "@/api/queries";
import type { Point } from "./tree-shape";

/** What a saved arrangement keeps of the viewer's own: where cards are, and the groups. */
export interface TreeSnapshot {
  readonly spots: Readonly<Record<string, Point>>;
  readonly groups: readonly TreeGroup[];
}

const NONE: readonly SavedTree[] = [];

/** The arrangements of the tree of `boardId` the viewer saved under a name, by name. */
export function useSavedTrees(boardId: string): readonly SavedTree[] {
  return useQuery(savedTreesQuery(boardId)).data?.items ?? NONE;
}

/** Writes to them, each of which has the list fetched again before it is done. */
export function useSavedTreeWrites(boardId: string) {
  const queryClient = useQueryClient();
  const onSettled = () =>
    queryClient.invalidateQueries({ queryKey: savedTreesQuery(boardId).queryKey });

  const create = useMutation({
    mutationFn: ({ name, spots, groups }: TreeSnapshot & { name: string }) =>
      unwrap(
        api.POST("/api/v1/boards/{boardId}/saved-trees", {
          params: { path: { boardId } },
          body: { name, spots, groups: [...groups] },
        }),
      ),
    onSettled,
  });
  const update = useMutation({
    mutationFn: ({
      savedTreeId,
      groups,
      ...changes
    }: { savedTreeId: string; name?: string } & Partial<TreeSnapshot>) =>
      unwrap(
        api.PATCH("/api/v1/saved-trees/{savedTreeId}", {
          params: { path: { savedTreeId } },
          body: { ...changes, ...(groups !== undefined && { groups: [...groups] }) },
        }),
      ),
    onSettled,
  });
  const remove = useMutation({
    mutationFn: (savedTreeId: string) =>
      ensureOk(
        api.DELETE("/api/v1/saved-trees/{savedTreeId}", { params: { path: { savedTreeId } } }),
      ),
    onSettled,
  });
  return { create, update, remove };
}
