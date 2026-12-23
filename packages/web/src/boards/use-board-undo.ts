import { ensureOk, unwrap } from "@kanbranch/api-client";
import { type QueryClient, type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/api/client";
import { boardQuery, workspaceBoardsQuery } from "@/api/queries";
import { readSetting, storeSetting } from "@/settings/stored-setting";
import {
  type BoardRequest,
  type BoardTransition,
  expectedAfter,
  isUnchangedFor,
  requestFor,
  type UndoDirection,
} from "./board-undo";
import { laneSortsFromStorage, laneSortsKey, storedLaneSorts, withLaneSort } from "./lane-sorts";
import { putTreeSpots } from "./tree-queries";
import { useUndoHistory } from "./undo-history";
import { useBoardMutation } from "./use-board-mutation";
import { arrangementNow, changeArrangement } from "./use-tree-arrangement";

/** A step that can't be replayed without overwriting what someone changed since. */
class ChangedSince extends Error {}

/**
 * Undoes the viewer's last change to the board `boardId` on Ctrl+Z (Cmd+Z), and redoes what
 * they undid on Ctrl+Y or Ctrl+Shift+Z, saying what in a toast. Fields keep the keys for their
 * own text, and confirmation dialogs too. A step someone else's change got in the way of is
 * dropped, with a word why. Presses wait for the step before them, and for the board's writes
 * in progress, whose steps the history only gets once the API answers.
 */
export function useBoardUndo(boardId: string): void {
  const history = useUndoHistory();
  const queryClient = useQueryClient();
  const { queryKey } = boardQuery(boardId);
  const write = useBoardMutation(boardId, {
    mutationFn: (request: BoardRequest) => sendRequest(boardId, request),
    expected: expectedAfter,
  });
  const queue = useRef(Promise.resolve());

  async function replay(transition: BoardTransition, direction: UndoDirection): Promise<void> {
    const board = queryClient.getQueryData(queryKey);
    const sortsKey = laneSortsKey(boardId);
    const sorts = laneSortsFromStorage(readSetting(sortsKey));
    const choices = { laneSorts: sorts, treeArrangement: arrangementNow(queryClient, boardId) };
    if (board === undefined || !isUnchangedFor(board, transition, direction, choices)) {
      throw new ChangedSince();
    }
    if (transition.kind === "treeArrangement") {
      const arrangement = direction === "undo" ? transition.before : transition.after;
      await changeArrangement(queryClient, boardId, arrangement);
      return;
    }
    if (transition.kind === "laneSort") {
      const sort = direction === "undo" ? transition.before : transition.after;
      const columnIds = board.columns.map(({ id }) => id);
      storeSetting(
        sortsKey,
        storedLaneSorts(withLaneSort(sorts, columnIds, transition.columnId, sort)),
      );
      return;
    }
    const request = requestFor(board, transition, direction);
    if (request !== undefined) {
      await write.mutateAsync(request);
      if (request.kind === "editBoard") {
        // Its workspace's list shows its name.
        const { queryKey: listKey } = workspaceBoardsQuery(board.workspaceId);
        void queryClient.invalidateQueries({ queryKey: listKey });
      }
    }
  }

  async function step(direction: UndoDirection): Promise<void> {
    if (history === null) {
      return;
    }
    await writesSettled(queryClient, queryKey);
    const taken = direction === "undo" ? history.popUndo(boardId) : history.popRedo(boardId);
    if (taken === undefined) {
      toast(`Nothing to ${direction}.`);
      return;
    }
    const transitions = direction === "undo" ? taken.transitions.toReversed() : taken.transitions;
    try {
      for (const transition of transitions) {
        await replay(transition, direction);
      }
    } catch (error) {
      toast.error(`Could not ${direction} ${taken.action}.`, {
        description: error instanceof ChangedSince ? "It changed since." : errorMessage(error),
      });
      return;
    }
    if (direction === "undo") {
      history.pushRedo(boardId, taken);
    } else {
      history.pushUndo(boardId, taken);
    }
    toast(`${direction === "undo" ? "Undid" : "Redid"} ${taken.action}.`);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const direction = undoKeyOf(event);
    if (direction === undefined || event.defaultPrevented || keepsKeysToItself(event.target)) {
      return;
    }
    event.preventDefault();
    queue.current = queue.current.then(() => step(direction));
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}

/** Resolves once no write keyed by `mutationKey` is in progress. */
function writesSettled(queryClient: QueryClient, mutationKey: QueryKey): Promise<void> {
  return new Promise((resolve) => {
    const settle = () => {
      if (queryClient.isMutating({ mutationKey }) === 0) {
        unsubscribe();
        resolve();
      }
    };
    const unsubscribe = queryClient.getMutationCache().subscribe(settle);
    settle();
  });
}

/** Which way a key press replays the history: Ctrl+Z undoes, Ctrl+Y and Ctrl+Shift+Z redo. */
export function undoKeyOf(event: KeyboardEvent): UndoDirection | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return undefined;
  }
  const key = event.key.toLowerCase();
  if (key === "z") {
    return event.shiftKey ? "redo" : "undo";
  }
  return key === "y" && !event.shiftKey ? "redo" : undefined;
}

/** Whether the press belongs to what has focus: text it edits, or a dialog asking a question. */
export function keepsKeysToItself(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.closest('input, textarea, select, [role="alertdialog"]') !== null)
  );
}

async function sendRequest(boardId: string, request: BoardRequest): Promise<unknown> {
  switch (request.kind) {
    case "editCard": {
      const { cardId, changes, revision } = request.edit;
      return unwrap(
        api.PATCH("/api/v1/cards/{cardId}", {
          params: {
            path: { cardId },
            header: revision === undefined ? {} : { "if-match": `"${revision}"` },
          },
          body: changes,
        }),
      );
    }
    case "moveCard": {
      const { cardId, columnId, beforeId } = request.placement;
      return unwrap(
        api.POST("/api/v1/cards/{cardId}/move", {
          params: { path: { cardId } },
          body: { columnId, beforeId },
        }),
      );
    }
    case "deleteCard":
      return ensureOk(
        api.DELETE("/api/v1/cards/{cardId}", { params: { path: { cardId: request.cardId } } }),
      );
    case "restoreCard":
      return unwrap(
        api.POST("/api/v1/cards/{cardId}/restore", {
          params: { path: { cardId: request.card.id } },
        }),
      );
    case "arrangeCards": {
      const { columnId, cardIds } = request.arrangement;
      return unwrap(
        api.PUT("/api/v1/columns/{columnId}/card-order", {
          params: { path: { columnId } },
          body: { cardIds: [...cardIds] },
        }),
      );
    }
    case "placeCards":
      return putTreeSpots(boardId, request.spots);
    case "editColumn":
      return unwrap(
        api.PATCH("/api/v1/columns/{columnId}", {
          params: { path: { columnId: request.columnId } },
          body: request.changes,
        }),
      );
    case "moveColumn": {
      const { columnId, beforeId } = request.placement;
      return unwrap(
        api.POST("/api/v1/columns/{columnId}/move", {
          params: { path: { columnId } },
          body: { beforeId },
        }),
      );
    }
    case "deleteColumn":
      return ensureOk(
        api.DELETE("/api/v1/columns/{columnId}", {
          params: { path: { columnId: request.columnId } },
        }),
      );
    case "restoreColumn":
      return unwrap(
        api.POST("/api/v1/columns/{columnId}/restore", {
          params: { path: { columnId: request.column.id } },
        }),
      );
    case "editBoard":
      return unwrap(
        api.PATCH("/api/v1/boards/{boardId}", {
          params: { path: { boardId } },
          body: request.changes,
        }),
      );
    case "shareScale":
      return ensureOk(
        api.DELETE("/api/v1/boards/{boardId}/scales/{kind}", {
          params: { path: { boardId, kind: request.scale } },
        }),
      );
    case "restoreScale":
      return unwrap(
        api.POST("/api/v1/scales/{scaleId}/restore", {
          params: { path: { scaleId: request.scaleId } },
        }),
      );
    case "editLevel":
      return unwrap(
        api.PATCH("/api/v1/levels/{levelId}", {
          params: { path: { levelId: request.levelId } },
          body: request.changes,
        }),
      );
    case "moveLevel": {
      const { levelId, beforeId } = request.placement;
      return unwrap(
        api.POST("/api/v1/levels/{levelId}/move", {
          params: { path: { levelId } },
          body: { beforeId },
        }),
      );
    }
    case "deleteLevel":
      return ensureOk(
        api.DELETE("/api/v1/levels/{levelId}", {
          params: {
            path: { levelId: request.levelId },
            query: request.moveCardsTo === null ? {} : { moveCardsTo: request.moveCardsTo },
          },
        }),
      );
    case "restoreLevel":
      return unwrap(
        api.POST("/api/v1/levels/{levelId}/restore", {
          params: { path: { levelId: request.levelId } },
        }),
      );
  }
}
