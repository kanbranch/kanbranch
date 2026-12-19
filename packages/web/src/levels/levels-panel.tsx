import type { Workspace } from "@kanbranch/api-client";
import { roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { workspaceScalesQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { ScaleLevels } from "./scale-levels";

/**
 * The levels a workspace's boards rate cards with, lowest first, for each scale. Owners and
 * admins add, rename, reorder and delete them; deleting one moves its cards to another level.
 */
export function LevelsPanel({ workspace }: { workspace: Workspace }) {
  const scales = useQuery(workspaceScalesQuery(workspace.id));

  if (scales.isError) {
    return <ErrorMessage title="Could not load the levels." error={scales.error} />;
  }
  if (scales.isPending) {
    return <p className="text-muted-foreground">Loading levels...</p>;
  }
  const canChange = roleAllows(workspace.role, "manageScales");

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground">
        Cards on this workspace's boards are rated with these levels, from lowest to highest, unless
        a board has its own.
      </p>
      {scales.data.items.map((scale) => (
        <ScaleLevels
          key={scale.id}
          workspaceId={workspace.id}
          scale={scale}
          canChange={canChange}
        />
      ))}
      {!canChange && (
        <p className="text-muted-foreground">Only owners and admins can change the levels.</p>
      )}
    </div>
  );
}
