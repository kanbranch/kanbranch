import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SettingsIcon } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { boardQuery } from "@/api/queries";
import { AccountMenu } from "@/auth/account-menu";
import { ErrorMessage } from "@/components/error-message";
import { Button } from "@/components/ui/button";
import { BoardSettingsSheet } from "./board-settings-sheet";
import { type CardActions, CardActionsProvider } from "./card-actions";
import { CardSheet } from "./card-sheet";
import { KanbanView } from "./kanban-view";
import { RuleSheet } from "./rule-sheet";
import { useBoardEvents } from "./use-board-events";

// React Flow and ELK only download when someone opens a tree.
const TreeView = lazy(() => import("./tree-view").then(({ TreeView }) => ({ default: TreeView })));

/** The ways a board can be shown. */
export type BoardViewName = "kanban" | "tree";

const VIEW_LINK_CLASS =
  "rounded-md px-2.5 py-1 text-muted-foreground text-sm hover:text-foreground data-[status=active]:bg-muted data-[status=active]:text-foreground";

export function BoardPage({ boardId, view }: { boardId: string; view: BoardViewName }) {
  const board = useQuery(boardQuery(boardId));
  useBoardEvents(boardId);
  const [ruleCardId, setRuleCardId] = useState<string | undefined>(undefined);
  const [editedCardId, setEditedCardId] = useState<string | undefined>(undefined);
  const [showingSettings, setShowingSettings] = useState(false);
  const cardActions = useMemo<CardActions>(
    () => ({ editCard: setEditedCardId, editRule: setRuleCardId }),
    [],
  );

  if (board.isPending) {
    return <p className="p-6 text-muted-foreground">Loading board...</p>;
  }
  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2">
        <Link to="/" className="text-muted-foreground text-sm hover:text-foreground">
          Boards
        </Link>
        <h1 className="min-w-0 font-semibold text-lg wrap-anywhere">{board.data.name}</h1>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Board settings"
          onClick={() => setShowingSettings(true)}
        >
          <SettingsIcon aria-hidden />
        </Button>
        <div className="ml-auto flex items-center gap-3">
          <nav aria-label="Board views" className="flex gap-1">
            <Link
              to="/boards/$boardId"
              params={{ boardId }}
              activeOptions={{ exact: true }}
              className={VIEW_LINK_CLASS}
            >
              Kanban
            </Link>
            <Link to="/boards/$boardId/tree" params={{ boardId }} className={VIEW_LINK_CLASS}>
              Tree
            </Link>
          </nav>
          <AccountMenu />
        </div>
      </header>
      <CardActionsProvider actions={cardActions}>
        {view === "kanban" ? (
          <KanbanView board={board.data} />
        ) : (
          <Suspense fallback={<p className="p-6 text-muted-foreground">Loading the tree...</p>}>
            <TreeView board={board.data} />
          </Suspense>
        )}
      </CardActionsProvider>
      <RuleSheet board={board.data} cardId={ruleCardId} onClose={() => setRuleCardId(undefined)} />
      <CardSheet
        board={board.data}
        cardId={editedCardId}
        onClose={() => setEditedCardId(undefined)}
      />
      <BoardSettingsSheet
        board={board.data}
        open={showingSettings}
        onClose={() => setShowingSettings(false)}
      />
    </div>
  );
}
