import { ApiError, unwrap, type WorkspaceExport } from "@kanbranch/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/api/client";
import { workspaceQuery } from "@/api/queries";
import { refreshWorkspaces } from "./use-workspace-edits";

/** Makes a workspace from a file another was exported to, with the viewer as its owner. */
export function useImportWorkspace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) =>
      unwrap(api.POST("/api/v1/workspaces/import", { body: await readExport(file) })),
    onSuccess: (workspace) =>
      queryClient.setQueryData(workspaceQuery(workspace.id).queryKey, workspace),
    onSettled: () => refreshWorkspaces(queryClient),
  });
}

/**
 * What a file holds, for the API to check whether it is an export.
 *
 * @throws Error if it isn't even JSON.
 */
async function readExport(file: File): Promise<WorkspaceExport> {
  try {
    return JSON.parse(await file.text());
  } catch (error) {
    throw new Error(`${file.name} is not a workspace exported by KanBranch.`, { cause: error });
  }
}

/**
 * Why an import failed, in words for people: the first thing wrong with the file, with where it
 * is in it, and whether there are more. The API stops looking after some, so not how many.
 */
export function importErrorMessage(error: unknown): string {
  const issues = error instanceof ApiError ? (error.problem?.issues ?? []) : [];
  const [first] = issues;
  if (first === undefined) {
    return errorMessage(error);
  }
  // A file of another kind, or from another version, is wrong as a whole.
  if (first.path === "format" || first.path === "version") {
    return first.message;
  }
  const where = `${first.message} (in ${first.path})`;
  return issues.length === 1 ? where : `${where} There are more problems.`;
}
