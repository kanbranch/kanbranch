import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { boardQuery } from "@/api/queries";
import { ErrorMessage } from "@/components/error-message";
import { BoardView } from "./board-view";

export function BoardPage({ boardId }: { boardId: string }) {
  const board = useQuery(boardQuery(boardId));

  if (board.isPending) {
    return <p className="p-6 text-muted-foreground">Loading board...</p>;
  }
  if (board.isError) {
    return <ErrorMessage title="Could not load the board." error={board.error} />;
  }
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-baseline gap-3 border-b px-4 py-3">
        <Link to="/" className="text-muted-foreground text-sm hover:text-foreground">
          Boards
        </Link>
        <h1 className="font-semibold text-lg">{board.data.name}</h1>
      </header>
      <BoardView board={board.data} />
    </div>
  );
}
