import type { BoardDetail, CardScale, Level } from "@kanbranch/api-client";
import { CARD_SCALES, roleAllows } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { workspaceQuery, workspaceScalesQuery } from "@/api/queries";
import { SCALE_NAMES } from "@/boards/card-levels";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { ScaleHeading, ScaleLevels } from "./scale-levels";
import { lossOnSharing } from "./shared-levels";
import { useOwnScale, useSharedScale } from "./use-level-edits";

/**
 * The levels a board rates its cards with, for each scale: its workspace's, which owners and
 * admins may copy into levels of its own, or its own, edited here and given up for the
 * workspace's again.
 */
export function BoardLevelsSetting({ board }: { board: BoardDetail }) {
  const headingId = useId();
  const workspace = useQuery(workspaceQuery(board.workspaceId));
  const role = workspace.data?.role;
  const canChange = role !== undefined && roleAllows(role, "manageScales");

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="font-semibold">
          Levels
        </h2>
        <p className="text-muted-foreground">
          What its cards are rated with, from lowest to highest: the workspace's levels, or its own.
        </p>
      </div>
      {CARD_SCALES.map((kind) =>
        board.scales[kind].boardId === null ? (
          <SharedScale key={kind} board={board} kind={kind} canChange={canChange} />
        ) : (
          <OwnScale key={kind} board={board} kind={kind} canChange={canChange} />
        ),
      )}
      {role !== undefined && !canChange && (
        <p className="text-muted-foreground">Only owners and admins can change the levels.</p>
      )}
    </section>
  );
}

/** A scale the board takes from its workspace, which it may copy into levels of its own. */
function SharedScale({
  board,
  kind,
  canChange,
}: {
  board: BoardDetail;
  kind: CardScale;
  canChange: boolean;
}) {
  const headingId = useId();
  const ownScale = useOwnScale(board.id, board.workspaceId);
  const { levels } = board.scales[kind];
  const scaleName = SCALE_NAMES[kind].toLowerCase();

  async function makeOwn(): Promise<void> {
    try {
      await ownScale.mutateAsync(kind);
    } catch (error) {
      toast.error(`Could not give the board ${scaleName} levels of its own.`, {
        description: errorMessage(error),
      });
    }
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <ScaleHeading
        id={headingId}
        kind={kind}
        action={
          canChange && (
            <Button
              variant="outline"
              size="sm"
              aria-label={`Use own levels for ${scaleName}`}
              disabled={ownScale.isPending}
              onClick={() => void makeOwn()}
            >
              Use own levels
            </Button>
          )
        }
      />
      <p className="text-muted-foreground">
        {levels.length === 0
          ? `The workspace's, which has none, so cards aren't rated on ${scaleName}.`
          : `The workspace's: ${levels.map((level) => level.name).join(", ")}.`}
      </p>
    </section>
  );
}

/** A scale of the board's own, edited here, which it may give up for its workspace's again. */
function OwnScale({
  board,
  kind,
  canChange,
}: {
  board: BoardDetail;
  kind: CardScale;
  canChange: boolean;
}) {
  const sharedScale = useSharedScale(board.id, board.workspaceId);
  const workspaceScales = useQuery({
    ...workspaceScalesQuery(board.workspaceId),
    enabled: canChange,
  });
  const shared = workspaceScales.data?.items.find((scale) => scale.kind === kind);
  const scaleName = SCALE_NAMES[kind].toLowerCase();

  async function share(): Promise<void> {
    try {
      await sharedScale.mutateAsync(kind);
    } catch (error) {
      toast.error(`Could not go back to the workspace's ${scaleName} levels.`, {
        description: errorMessage(error),
      });
    }
  }

  return (
    <ScaleLevels
      workspaceId={board.workspaceId}
      scale={board.scales[kind]}
      canChange={canChange}
      detail="This board's own, apart from the workspace's."
      action={
        canChange && (
          <ConfirmButton
            variant="outline"
            label="Use workspace's levels"
            ariaLabel={`Use workspace's levels for ${scaleName}`}
            title={`Use the workspace's ${scaleName} levels?`}
            description={sharingText(board, kind, shared?.levels)}
            pending={sharedScale.isPending}
            onConfirm={() => void share()}
          />
        )
      }
    />
  );
}

/** What going back to the workspace's levels does, once they are known. */
function sharingText(
  board: BoardDetail,
  kind: CardScale,
  sharedLevels: readonly Level[] | undefined,
): string {
  const deleted = `This board's own ${SCALE_NAMES[kind].toLowerCase()} levels are deleted.`;
  if (sharedLevels === undefined) {
    return `${deleted} Its cards keep levels whose name the workspace's have too, and lose the others.`;
  }
  const loss = lossOnSharing(board, kind, sharedLevels);
  if (loss.cardCount === 0) {
    return `${deleted} Its cards keep their levels: the workspace's have the same names.`;
  }
  const names = new Intl.ListFormat("en", { type: "disjunction" }).format(
    loss.levels.map((level) => level.name),
  );
  const cards = loss.cardCount === 1 ? "1 card" : `${loss.cardCount} cards`;
  const verb = loss.cardCount === 1 ? "loses its" : "lose their";
  return `${deleted} ${cards} rated ${names} ${verb} level: the workspace's have none by that name.`;
}
