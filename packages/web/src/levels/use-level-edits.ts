import {
  type BoardDetail,
  type CardScale,
  ensureOk,
  type Scale,
  unwrap,
} from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/api/client";
import { boardQuery, workspaceScalesQuery } from "@/api/queries";
import type { UndoStep } from "@/boards/board-undo";
import {
  type LevelChanges,
  levelAddingStep,
  levelDeletingStep,
  levelEditingStep,
  levelMovingStep,
  scaleOwningStep,
  scaleSharingStep,
} from "@/boards/setup-undo";
import { useUndoHistory } from "@/boards/undo-history";
import type { LevelPlacement } from "./level-moves";

// Level changes wait for the API's answer: they are rare, and boards that use the levels
// refetch them once they are made.

/** Refreshes the workspace's scales, and the boards that show their levels, once a change settles. */
function useRefreshLevels(workspaceId: string): () => Promise<void> {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: workspaceScalesQuery(workspaceId).queryKey }),
      // Every board query, as `boardQuery` keys them: the workspace's boards show its levels.
      queryClient.invalidateQueries({ queryKey: ["boards"] }),
    ]);
  };
}

interface LevelMutationOptions<Variables, Data> {
  /** The board whose own levels change, or null for the workspace's. */
  readonly boardId: string | null;
  readonly mutationFn: (variables: Variables) => Promise<Data>;
  /** The scale as it is before the change `variables` asks for. */
  readonly scaleBefore: (variables: Variables) => Scale;
  /** What Ctrl+Z takes back on the board, once the API took the change. */
  readonly undoStep: (variables: Variables, data: Data, before: Scale) => UndoStep | undefined;
}

/**
 * A change to the levels of a workspace, or of one of its boards, which the board's undo history
 * then keeps. The workspace's belong to no board, so nothing takes them back.
 */
function useLevelMutation<Variables, Data>(
  workspaceId: string,
  { boardId, mutationFn, scaleBefore, undoStep }: LevelMutationOptions<Variables, Data>,
) {
  const refresh = useRefreshLevels(workspaceId);
  const history = useUndoHistory();
  return useMutation({
    // Shares the board's key, so undo waits for it, as for the board's other writes.
    ...(boardId !== null && { mutationKey: boardQuery(boardId).queryKey }),
    mutationFn,
    onMutate: (variables: Variables) => ({ before: scaleBefore(variables) }),
    onSuccess: (data, variables, { before }) => {
      const step = boardId === null ? undefined : undoStep(variables, data, before);
      if (boardId !== null && step !== undefined) {
        history?.record(boardId, step);
      }
    },
    onSettled: refresh,
  });
}

/** Adds a level last on `scale`. */
export function useAddLevel(workspaceId: string, scale: Scale) {
  return useLevelMutation(workspaceId, {
    boardId: scale.boardId,
    mutationFn: (name: string) =>
      unwrap(
        api.POST("/api/v1/scales/{scaleId}/levels", {
          params: { path: { scaleId: scale.id } },
          body: { name },
        }),
      ),
    scaleBefore: () => scale,
    undoStep: (_name, level, before) => levelAddingStep(before, level),
  });
}

/** Renames a level of `scale` or changes its color. */
export function useUpdateLevel(workspaceId: string, scale: Scale) {
  return useLevelMutation(workspaceId, {
    boardId: scale.boardId,
    mutationFn: ({ levelId, changes }: { levelId: string; changes: LevelChanges }) =>
      unwrap(
        api.PATCH("/api/v1/levels/{levelId}", { params: { path: { levelId } }, body: changes }),
      ),
    scaleBefore: () => scale,
    undoStep: ({ levelId, changes }, _level, before) => levelEditingStep(before, levelId, changes),
  });
}

/** Moves a level of `scale` to another place on it. */
export function useMoveLevel(workspaceId: string, scale: Scale) {
  return useLevelMutation(workspaceId, {
    boardId: scale.boardId,
    mutationFn: ({ levelId, beforeId }: LevelPlacement) =>
      unwrap(
        api.POST("/api/v1/levels/{levelId}/move", {
          params: { path: { levelId } },
          body: beforeId === undefined ? {} : { beforeId },
        }),
      ),
    scaleBefore: () => scale,
    undoStep: (placement, _level, before) => levelMovingStep(before, placement),
  });
}

/**
 * Deletes a level of `scale`, moving its cards to `moveCardsTo`, or leaving them without a level
 * if null.
 */
export function useDeleteLevel(workspaceId: string, scale: Scale) {
  return useLevelMutation(workspaceId, {
    boardId: scale.boardId,
    mutationFn: ({ levelId, moveCardsTo }: { levelId: string; moveCardsTo: string | null }) =>
      ensureOk(
        api.DELETE("/api/v1/levels/{levelId}", {
          params: {
            path: { levelId },
            query: moveCardsTo === null ? {} : { moveCardsTo },
          },
        }),
      ),
    scaleBefore: () => scale,
    undoStep: ({ levelId, moveCardsTo }, _answer, before) =>
      levelDeletingStep(before, levelId, moveCardsTo),
  });
}

/**
 * Gives `board` a copy of its workspace's levels of a kind, which its cards move to and which
 * then change apart from the workspace's.
 */
export function useOwnScale(board: BoardDetail) {
  return useLevelMutation(board.workspaceId, {
    boardId: board.id,
    mutationFn: (kind: CardScale) =>
      unwrap(
        api.PUT("/api/v1/boards/{boardId}/scales/{kind}", {
          params: { path: { boardId: board.id, kind } },
        }),
      ),
    scaleBefore: (kind) => board.scales[kind],
    undoStep: (_kind, scale) => scaleOwningStep(scale),
  });
}

/**
 * Puts `board` back on its workspace's levels of a kind, deleting its own. Its cards keep a level
 * whose name the workspace's have, whatever its case, and lose the others.
 */
export function useSharedScale(board: BoardDetail) {
  return useLevelMutation(board.workspaceId, {
    boardId: board.id,
    mutationFn: (kind: CardScale) =>
      ensureOk(
        api.DELETE("/api/v1/boards/{boardId}/scales/{kind}", {
          params: { path: { boardId: board.id, kind } },
        }),
      ),
    scaleBefore: (kind) => board.scales[kind],
    undoStep: (_kind, _answer, before) => scaleSharingStep(before),
  });
}
