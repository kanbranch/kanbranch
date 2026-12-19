import type { BoardDetail } from "@kanbranch/api-client";
import { LOCK_POLICIES, type LockPolicy } from "@kanbranch/core";
import { useQuery } from "@tanstack/react-query";
import { SettingsIcon } from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardQuery } from "@/api/queries";
import { ChoiceRadios } from "@/components/choice-radios";
import type { WindowTokens } from "@/components/content-area";
import { DeleteSetting } from "@/components/delete-setting";
import { ErrorMessage } from "@/components/error-message";
import { FloatingWindow } from "@/components/floating-window";
import { NameSetting } from "@/components/name-setting";
import { PAGE_BAR_WINDOW_TOKENS } from "@/components/page-bar";
import { boardSettingsWindowOf, useAppWindows, useShownWindow } from "@/layout/app-windows";
import { BoardLevelsSetting } from "@/levels/board-levels-setting";
import { LOCK_POLICY_TEXT } from "./board-settings";
import { useDeleteBoard, useUpdateBoard } from "./use-board-edits";

/** Wide enough for the name field beside its text. */
const WINDOW_TOKENS: WindowTokens = { ...PAGE_BAR_WINDOW_TOKENS, "--win-width": "720px" };

/** The window a board's bar opens on its settings, each saved as soon as it changes. */
export function BoardSettingsWindow() {
  const windows = useAppWindows();
  const open = boardSettingsWindowOf(windows.open);
  const shown = useShownWindow(open);
  if (shown === undefined) {
    return null;
  }

  return (
    <FloatingWindow
      title="Board settings"
      icon={<SettingsIcon aria-hidden />}
      tokens={WINDOW_TOKENS}
      open={open !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          windows.close();
        }
      }}
    >
      <BoardSettingsContent boardId={shown.boardId} />
    </FloatingWindow>
  );
}

function BoardSettingsContent({ boardId }: { boardId: string }) {
  const board = useQuery(boardQuery(boardId));

  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  if (board.isPending) {
    return <p className="text-muted-foreground">Loading...</p>;
  }
  return <BoardSettingsPanel board={board.data} />;
}

/** A board's name, lock policy and levels, and deleting it. */
function BoardSettingsPanel({ board }: { board: BoardDetail }) {
  const updateBoard = useUpdateBoard(board.id, board.workspaceId);
  const deleteBoard = useDeleteBoard(board.id, board.workspaceId);
  const cardCount = board.cards.length === 1 ? "1 card" : `${board.cards.length} cards`;

  async function rename(name: string): Promise<void> {
    await updateBoard.mutateAsync({ name });
    toast.success(`Renamed the board to ${name}.`);
  }

  async function changeLockPolicy(lockPolicy: LockPolicy): Promise<void> {
    try {
      await updateBoard.mutateAsync({ lockPolicy });
    } catch (error) {
      toast.error("Could not change how locked cards move.", { description: errorMessage(error) });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <NameSetting
        name={board.name}
        detail="Shown in the sidebar and to every member of the workspace."
        onRename={rename}
      />
      <fieldset>
        <legend className="mb-3 font-semibold">Moving locked cards</legend>
        <ChoiceRadios
          choices={LOCK_POLICIES}
          text={LOCK_POLICY_TEXT}
          value={board.lockPolicy}
          onChange={(lockPolicy) => void changeLockPolicy(lockPolicy)}
        />
      </fieldset>
      <BoardLevelsSetting board={board} />
      <DeleteSetting
        kind="board"
        name={board.name}
        detail="Removes its columns and cards for everyone."
        warning={`Its columns and ${cardCount} go with it, with their links and unlock rules.`}
        pending={deleteBoard.isPending}
        onDelete={() => deleteBoard.mutateAsync()}
      />
    </div>
  );
}
