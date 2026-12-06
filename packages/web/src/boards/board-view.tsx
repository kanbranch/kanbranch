import type { ColumnCategory } from "@kanbranch/core";
import { LockIcon } from "lucide-react";
import type { BoardDetail } from "@/api/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { boardLanes, type CardTile, type Lane } from "./board-lanes";

const CATEGORY_DOT: Record<ColumnCategory, string> = {
  not_started: "bg-muted-foreground/40",
  active: "bg-sky-500",
  done: "bg-emerald-500",
};

/** Read-only kanban view: one lane per column, locked cards marked with what they wait on. */
export function BoardView({ board }: { board: BoardDetail }) {
  return (
    <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto p-4">
      {boardLanes(board).map((lane) => (
        <LaneView key={lane.column.id} lane={lane} />
      ))}
    </div>
  );
}

function LaneView({ lane: { column, tiles } }: { lane: Lane }) {
  const headingId = `column-${column.id}`;
  return (
    <section
      aria-labelledby={headingId}
      className="flex max-h-full w-72 shrink-0 flex-col gap-2 rounded-xl bg-muted/60 p-2"
    >
      <header className="flex items-center gap-2 px-1 py-0.5">
        <span aria-hidden className={cn("size-2 rounded-full", CATEGORY_DOT[column.category])} />
        <h2 id={headingId} className="font-medium text-sm">
          {column.name}
        </h2>
        <span className="ml-auto text-muted-foreground text-xs">{tiles.length}</span>
      </header>
      <ol className="flex flex-col gap-2 overflow-y-auto">
        {tiles.map((tile) => (
          <li key={tile.card.id}>
            <CardTileView tile={tile} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function CardTileView({ tile: { card, waitingOn } }: { tile: CardTile }) {
  const hasContent = card.description !== "" || waitingOn.length > 0;
  return (
    <Card size="sm" className={cn(card.locked && "bg-muted/40 text-muted-foreground")}>
      <CardHeader>
        <CardTitle>{card.title}</CardTitle>
        {card.locked && (
          <CardAction>
            <Badge variant="outline">
              <LockIcon data-icon="inline-start" aria-hidden />
              Locked
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      {hasContent && (
        <CardContent className="flex flex-col gap-1">
          {card.description !== "" && (
            <p className="line-clamp-2 text-muted-foreground">{card.description}</p>
          )}
          {waitingOn.length > 0 && (
            <p className="text-xs">
              Waiting on {waitingOn.map((prerequisite) => prerequisite.title).join(", ")}
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
