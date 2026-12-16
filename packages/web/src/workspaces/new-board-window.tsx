import { useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { useCreateBoard } from "@/boards/use-board-edits";
import { FloatingWindow } from "@/components/floating-window";
import { NameForm } from "@/components/name-form";
import { type NewBoardWindowState, newBoardWindowOf, useAppWindows } from "@/layout/app-windows";
import { NAMING_WINDOW_TOKENS } from "./new-workspace-window";

/** A window that makes a board in a workspace, opened from its page, then opens the board. */
export function NewBoardWindow() {
  const windows = useAppWindows();
  const open = newBoardWindowOf(windows.open);
  // Kept while the window closes, so it doesn't blank out.
  const [shown, setShown] = useState<NewBoardWindowState | undefined>(open);
  if (open !== undefined && open !== shown) {
    setShown(open);
  }
  if (shown === undefined) {
    return null;
  }

  return (
    <FloatingWindow
      title="New board"
      icon={<PlusIcon aria-hidden />}
      tokens={NAMING_WINDOW_TOKENS}
      open={open !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          windows.close();
        }
      }}
    >
      <NewBoardForm key={shown.workspaceId} workspaceId={shown.workspaceId} />
    </FloatingWindow>
  );
}

function NewBoardForm({ workspaceId }: { workspaceId: string }) {
  const createBoard = useCreateBoard(workspaceId);
  const windows = useAppWindows();
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">
        A board holds cards in columns, and the links that unlock one card after another.
      </p>
      <NameForm
        label="Board name"
        hideLabel
        placeholder="e.g. Launch plan"
        submitLabel="Create board"
        pendingLabel="Creating..."
        onSubmit={async (name) => {
          const board = await createBoard.mutateAsync(name);
          windows.close();
          await navigate({ to: "/boards/$boardId", params: { boardId: board.id } });
        }}
      />
    </div>
  );
}
