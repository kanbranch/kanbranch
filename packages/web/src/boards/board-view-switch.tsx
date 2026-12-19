import { Link } from "@tanstack/react-router";
import { KanbanIcon, WorkflowIcon } from "lucide-react";

const VIEW_CLASS =
  "flex items-center gap-1.5 rounded-[7px] px-2.5 font-semibold text-[13px] text-muted-foreground outline-none ring-ring hover:text-foreground focus-visible:ring-2 aria-[current=page]:bg-active aria-[current=page]:text-foreground [&>svg]:size-3.5";
/** Narrow bars keep the views' names for screen readers only. */
const LABEL_CLASS = "sr-only @md/bar:not-sr-only";

/**
 * A board's views as links in one frame, in its page's bar, with the current one filled. They
 * keep the page's search.
 */
export function BoardViewSwitch({ boardId }: { boardId: string }) {
  return (
    <nav
      aria-label="Board views"
      className="flex h-7 items-stretch rounded-[8px] border bg-(--ws-switch-fill)"
    >
      <Link
        to="/boards/$boardId"
        params={{ boardId }}
        search
        activeOptions={{ exact: true }}
        className={VIEW_CLASS}
      >
        <KanbanIcon aria-hidden />
        <span className={LABEL_CLASS}>Kanban</span>
      </Link>
      <Link to="/boards/$boardId/tree" params={{ boardId }} search className={VIEW_CLASS}>
        <WorkflowIcon aria-hidden />
        <span className={LABEL_CLASS}>Tree</span>
      </Link>
    </nav>
  );
}
