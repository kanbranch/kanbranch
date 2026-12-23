import type { BoardChange, BoardDetail, CardAtChange, HistoryEntry } from "@kanbranch/api-client";
import {
  actorText,
  changeDetails,
  changeHeadline,
  type HistoryLine,
  type HistoryPart,
} from "@kanbranch/core";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ArchiveRestoreIcon,
  ArrowRightIcon,
  Columns3Icon,
  HistoryIcon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  SettingsIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { errorMessage } from "@/api/client";
import { boardHistoryQuery, boardQuery } from "@/api/queries";
import type { WindowTokens } from "@/components/content-area";
import { ErrorMessage } from "@/components/error-message";
import { FloatingWindow } from "@/components/floating-window";
import { PAGE_BAR_WINDOW_TOKENS } from "@/components/page-bar";
import { Button } from "@/components/ui/button";
import { boardHistoryWindowOf, useAppWindows, useShownWindow } from "@/layout/app-windows";
import { timeAgo } from "@/lib/relative-time";
import { SCALE_ICONS } from "./level-icons";
import { useRestoreCard } from "./use-card-edits";

const WINDOW_TOKENS: WindowTokens = { ...PAGE_BAR_WINDOW_TOKENS, "--win-width": "600px" };

/**
 * The window a board's bar opens on its history: who changed what, newest first. Cards deleted
 * that the board still keeps can be restored from their entry.
 */
export function BoardHistoryWindow() {
  const windows = useAppWindows();
  const open = boardHistoryWindowOf(windows.open);
  const shown = useShownWindow(open);
  if (shown === undefined) {
    return null;
  }

  return (
    <FloatingWindow
      title="Board history"
      icon={<HistoryIcon aria-hidden />}
      tokens={WINDOW_TOKENS}
      open={open !== undefined}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          windows.close();
        }
      }}
    >
      <BoardHistoryContent boardId={shown.boardId} />
    </FloatingWindow>
  );
}

function BoardHistoryContent({ boardId }: { boardId: string }) {
  const history = useInfiniteQuery(boardHistoryQuery(boardId));
  const board = useQuery(boardQuery(boardId));

  if (history.isError) {
    return <ErrorMessage title="Could not load the board's history." error={history.error} />;
  }
  if (history.isPending) {
    return <p className="text-muted-foreground">Loading...</p>;
  }
  const entries = history.data.pages.flatMap((page) => page.items);
  if (entries.length === 0) {
    return <p className="text-muted-foreground">No changes recorded yet.</p>;
  }
  const now = new Date();
  return (
    <div className="flex flex-col gap-4">
      <ol aria-label="Changes, newest first" className="flex flex-col">
        {entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} boardId={boardId} board={board.data} now={now} />
        ))}
      </ol>
      {history.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="self-center"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? "Loading..." : "Show older changes"}
        </Button>
      )}
    </div>
  );
}

function HistoryRow({
  entry,
  boardId,
  board,
  now,
}: {
  entry: HistoryEntry;
  boardId: string;
  board: BoardDetail | undefined;
  now: Date;
}) {
  const Icon = changeIcon(entry.change);
  const details = changeDetails(entry.change);
  return (
    <li className="flex gap-3 border-border border-b py-2.5 last:border-b-0">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="wrap-anywhere">
          <span className="font-semibold">{actorText(entry.actor)}</span>{" "}
          <LineText line={changeHeadline(entry.change)} board={board} />
        </p>
        {details.length > 0 && (
          <ul className="mt-1 flex flex-col gap-0.5 text-muted-foreground text-xs">
            {details.map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are never reordered.
              <li key={index} className="wrap-anywhere">
                <LineText line={line} board={board} />
              </li>
            ))}
          </ul>
        )}
        {entry.restorable && entry.change.kind === "cardDeleted" && (
          <RestoreButton boardId={boardId} card={entry.change.card} />
        )}
      </div>
      <time
        dateTime={entry.at}
        title={new Date(entry.at).toLocaleString()}
        className="mt-0.5 shrink-0 text-muted-foreground text-xs"
      >
        {timeAgo(entry.at, now)}
      </time>
    </li>
  );
}

/** Puts a deleted card back on its board. */
function RestoreButton({ boardId, card }: { boardId: string; card: CardAtChange }) {
  const restoreCard = useRestoreCard(boardId);

  async function restore(): Promise<void> {
    try {
      await restoreCard.mutateAsync(card.id);
      toast(`Restored "${card.title}".`);
    } catch (error) {
      toast.error(`Could not restore "${card.title}".`, { description: errorMessage(error) });
    }
  }

  return (
    <Button
      variant="outline"
      size="xs"
      className="mt-1.5"
      aria-label={`Restore #${card.number} ${card.title}`}
      disabled={restoreCard.isPending}
      onClick={() => void restore()}
    >
      <ArchiveRestoreIcon data-icon="inline-start" aria-hidden />
      {restoreCard.isPending ? "Restoring..." : "Restore"}
    </Button>
  );
}

function LineText({ line, board }: { line: HistoryLine; board: BoardDetail | undefined }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: a line's parts are never reordered.
  return line.map((part, index) => <PartText key={index} part={part} board={board} />);
}

function PartText({ part, board }: { part: HistoryPart; board: BoardDetail | undefined }) {
  if (typeof part === "string") {
    return part;
  }
  if ("name" in part) {
    return <span className="font-medium text-foreground">{part.name}</span>;
  }
  return <CardText card={part.card} board={board} />;
}

/** A card the history names, which opens its window while it is still on the board. */
function CardText({ card, board }: { card: CardAtChange; board: BoardDetail | undefined }) {
  const windows = useAppWindows();
  const text = (
    <>
      <span className="font-normal text-muted-foreground tabular-nums">#{card.number}</span>{" "}
      {card.title}
    </>
  );
  if (board === undefined || !board.cards.some(({ id }) => id === card.id)) {
    return <span className="font-medium text-foreground">{text}</span>;
  }
  return (
    <button
      type="button"
      className="rounded-sm font-medium text-foreground underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      onClick={() =>
        windows.show({ kind: "card", boardId: board.id, cardId: card.id, reveal: true })
      }
    >
      {text}
    </button>
  );
}

function changeIcon(change: BoardChange): LucideIcon {
  switch (change.kind) {
    case "cardAdded":
      return PlusIcon;
    case "cardEdited":
      return PencilIcon;
    case "cardMoved":
      return ArrowRightIcon;
    case "cardDeleted":
      return Trash2Icon;
    case "cardRestored":
      return ArchiveRestoreIcon;
    case "columnAdded":
    case "columnEdited":
    case "columnDeleted":
    case "columnRestored":
      return Columns3Icon;
    case "boardEdited":
      return SettingsIcon;
    case "tagDeleted":
      return TagIcon;
    case "boardLevelsChanged":
    case "levelAdded":
    case "levelEdited":
    case "levelMoved":
    case "levelDeleted":
    case "levelRestored":
      return SCALE_ICONS[change.scale];
  }
}
