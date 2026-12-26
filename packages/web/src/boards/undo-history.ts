import { createContext, useContext } from "react";
import type { BoardTransition, UndoStep } from "./board-undo";

/** How many steps each board keeps to undo. */
export const MAX_UNDO_STEPS = 100;

/**
 * What the viewer did on each board in this tab, to undo, and what they undid, to redo. Doing
 * something new forgets what was undone, as in an editor.
 */
export class UndoHistory {
  readonly #done = new Map<string, UndoStep[]>();
  readonly #undone = new Map<string, UndoStep[]>();
  readonly #turns = new Map<string, Promise<unknown>>();

  /**
   * Runs `work` on `boardId` once the work given before it there is done, whether or not that
   * failed. For changes made of several writes, such as undoing a step, which another change must
   * not get in the middle of.
   */
  inTurn<Result>(boardId: string, work: () => Promise<Result>): Promise<Result> {
    const turn = (this.#turns.get(boardId) ?? Promise.resolve()).then(work, work);
    this.#turns.set(boardId, turn);
    return turn;
  }

  /** Keeps `step`, done on `boardId`, to undo, and forgets what was undone there. */
  record(boardId: string, step: UndoStep): void {
    this.pushUndo(boardId, step);
    this.#undone.delete(boardId);
  }

  /** Adds `transitions` to the last step done on `boardId`, as part of the same action. */
  join(boardId: string, transitions: readonly BoardTransition[]): void {
    const steps = this.#done.get(boardId);
    const last = steps?.pop();
    if (steps !== undefined && last !== undefined) {
      steps.push({ ...last, transitions: [...last.transitions, ...transitions] });
    }
  }

  /** Takes the last step done on `boardId`, to undo it. */
  popUndo(boardId: string): UndoStep | undefined {
    return this.#done.get(boardId)?.pop();
  }

  /** Takes the last step undone on `boardId`, to redo it. */
  popRedo(boardId: string): UndoStep | undefined {
    return this.#undone.get(boardId)?.pop();
  }

  /** Keeps `step` to undo again, as after redoing it. */
  pushUndo(boardId: string, step: UndoStep): void {
    const steps = this.#done.get(boardId) ?? [];
    this.#done.set(boardId, [...steps, step].slice(-MAX_UNDO_STEPS));
  }

  /** Keeps `step`, just undone, to redo it. */
  pushRedo(boardId: string, step: UndoStep): void {
    const steps = this.#undone.get(boardId) ?? [];
    this.#undone.set(boardId, [...steps, step].slice(-MAX_UNDO_STEPS));
  }
}

/** The viewer's undo history, which `AppLayout` holds; null outside it. */
export const UndoHistoryContext = createContext<UndoHistory | null>(null);

/** The viewer's undo history, or null outside `AppLayout`, where nothing is recorded. */
export function useUndoHistory(): UndoHistory | null {
  return useContext(UndoHistoryContext);
}
