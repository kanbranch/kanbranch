import { unwrap, type WorkspaceExport } from "@kanbranch/api-client";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/api/client";
import { downloadText } from "@/lib/download";

/** What an export is saved as: the workspace's name and the day, e.g. `acme-labs-2026-12-24.json`. */
export function exportFileName({ exportedAt, workspace }: WorkspaceExport): string {
  const name = workspace.name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return `${name || "workspace"}-${exportedAt.slice(0, "2026-12-24".length)}.json`;
}

/** Downloads all of a workspace's data as a JSON file, which owners and admins may. */
export function useExportWorkspace(workspaceId: string) {
  return useMutation({
    mutationFn: () =>
      unwrap(
        api.GET("/api/v1/workspaces/{workspaceId}/export", { params: { path: { workspaceId } } }),
      ),
    onSuccess: (data) =>
      downloadText(exportFileName(data), JSON.stringify(data, null, 2), "application/json"),
  });
}
