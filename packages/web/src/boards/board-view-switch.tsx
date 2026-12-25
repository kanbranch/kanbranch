import { Link } from "@tanstack/react-router";
import { KanbanIcon, WorkflowIcon } from "lucide-react";
import { SWITCH_FRAME, SWITCH_OPTION } from "@/components/control-surface";

/** Narrow bars keep the views' names for screen readers only. */
const LABEL_CLASS = "sr-only @md/bar:not-sr-only";

/**
 * A board's views as links in one frame, in its page's bar, with the current one filled. They
 * keep the page's search.
 */
export function BoardViewSwitch({ boardId }: { boardId: string }) {
  return (
    <nav aria-label="Board views" className={SWITCH_FRAME}>
      <Link
        to="/boards/$boardId"
        params={{ boardId }}
        search
        activeOptions={{ exact: true }}
        className={SWITCH_OPTION}
      >
        <KanbanIcon aria-hidden />
        <span className={LABEL_CLASS}>Kanban</span>
      </Link>
      <Link to="/boards/$boardId/tree" params={{ boardId }} search className={SWITCH_OPTION}>
        <WorkflowIcon aria-hidden />
        <span className={LABEL_CLASS}>Tree</span>
      </Link>
    </nav>
  );
}
