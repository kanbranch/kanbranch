import type { Viewport } from "@xyflow/react";
import { createContext, useContext } from "react";

/**
 * Where the viewer left each board's views in this tab, so that a view they come back to, such as
 * on switching between the kanban and the tree, shows as they left it. `AppLayout` holds it.
 */
export class BoardViewMemory {
  readonly #trees = new Map<string, Viewport>();
  readonly #boardScrolls = new Map<string, number>();
  readonly #columnScrolls = new Map<string, number>();

  /** Where the tree of board `boardId` was panned and zoomed to, if it was shown. */
  treeOf(boardId: string): Viewport | undefined {
    return this.#trees.get(boardId);
  }

  rememberTree(boardId: string, viewport: Viewport): void {
    this.#trees.set(boardId, viewport);
  }

  /** How far the kanban of board `boardId` was scrolled sideways, 0 if it wasn't. */
  kanbanScrollOf(boardId: string): number {
    return this.#boardScrolls.get(boardId) ?? 0;
  }

  rememberKanbanScroll(boardId: string, left: number): void {
    this.#boardScrolls.set(boardId, left);
  }

  /** How far the column `columnId` was scrolled down in the kanban, 0 if it wasn't. */
  columnScrollOf(columnId: string): number {
    return this.#columnScrolls.get(columnId) ?? 0;
  }

  rememberColumnScroll(columnId: string, top: number): void {
    this.#columnScrolls.set(columnId, top);
  }
}

/** The tab's memory of the board views, which `AppLayout` holds; null outside it. */
export const BoardViewMemoryContext = createContext<BoardViewMemory | null>(null);

/** The tab's memory of the board views, or null outside `AppLayout`, where nothing is kept. */
export function useBoardViewMemory(): BoardViewMemory | null {
  return useContext(BoardViewMemoryContext);
}
