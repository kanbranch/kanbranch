import { type QueryClient, type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { z } from "zod";
import { followEvents } from "@/api/event-stream";
import { boardQuery, workspaceQuery, workspacesQuery } from "@/api/queries";

const workspaceEventSchema = z.object({ workspaceId: z.string() });

/**
 * Keeps what the app shows current, whoever changes it: the viewer's workspaces with all that is
 * cached about each, and the board `boardId` names, if any. It follows one event stream for all
 * of them, as browsers open few connections to a server over HTTP/1.1.
 *
 * What a write in progress changes is left alone until it settles, as fetching it meanwhile
 * would briefly show it as it was, or fail for a workspace being left or deleted.
 */
export function useLiveEvents(boardId: string | undefined): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refreshBoard = () => {
      if (boardId !== undefined) {
        refreshUnlessWriting(queryClient, boardQuery(boardId).queryKey);
      }
    };
    const refreshWorkspaces = () =>
      void queryClient.invalidateQueries({
        queryKey: workspacesQuery().queryKey,
        predicate: ({ queryKey }) =>
          queryKey.length < 2 || !isWriting(queryClient, queryKey.slice(0, 2)),
      });
    const query = boardId === undefined ? "" : `?boardId=${encodeURIComponent(boardId)}`;

    return followEvents(`/api/v1/events${query}`, {
      on: {
        board: refreshBoard,
        workspace: (data) => {
          const workspaceId = workspaceIdOf(data);
          if (workspaceId === undefined) {
            refreshWorkspaces();
            return;
          }
          void queryClient.invalidateQueries({ queryKey: workspacesQuery().queryKey, exact: true });
          refreshUnlessWriting(queryClient, workspaceQuery(workspaceId).queryKey);
        },
        workspaces: refreshWorkspaces,
      },
      reconnected: () => {
        refreshBoard();
        refreshWorkspaces();
      },
    });
  }, [queryClient, boardId]);
}

/** Fetches what is cached under `queryKey` again, unless a write keyed by it is in progress. */
function refreshUnlessWriting(queryClient: QueryClient, queryKey: QueryKey): void {
  if (!isWriting(queryClient, queryKey)) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

function isWriting(queryClient: QueryClient, mutationKey: QueryKey): boolean {
  return queryClient.isMutating({ mutationKey }) > 0;
}

/** The workspace a `workspace` event names, or undefined for data that names none. */
export function workspaceIdOf(data: string): string | undefined {
  try {
    const parsed = workspaceEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data.workspaceId : undefined;
  } catch {
    return undefined;
  }
}
