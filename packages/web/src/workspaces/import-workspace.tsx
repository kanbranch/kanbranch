import type { Workspace } from "@kanbranch/api-client";
import { UploadIcon } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { importErrorMessage, useImportWorkspace } from "./workspace-import";

/** A button that makes a workspace from the exported file the viewer picks, or says why not. */
export function ImportWorkspace({
  onImported,
}: {
  onImported: (workspace: Workspace) => Promise<unknown>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const importWorkspace = useImportWorkspace();

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-muted-foreground">Or make one from an exported workspace.</p>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="Exported workspace"
          className="hidden"
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            // So that picking the same file again, once fixed, counts as a change.
            event.target.value = "";
            if (file !== undefined) {
              importWorkspace.mutate(file, {
                onSuccess: (workspace) => void onImported(workspace),
              });
            }
          }}
        />
        <Button
          variant="outline"
          disabled={importWorkspace.isPending}
          onClick={() => picker.current?.click()}
        >
          <UploadIcon data-icon="inline-start" aria-hidden />
          {importWorkspace.isPending ? "Importing..." : "Import a file"}
        </Button>
      </div>
      {importWorkspace.isError && (
        <p role="alert" className="wrap-anywhere text-destructive text-sm">
          {importErrorMessage(importWorkspace.error)}
        </p>
      )}
    </div>
  );
}
