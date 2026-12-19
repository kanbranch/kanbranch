import { ApiError, type BoardDetail, PROBLEM_TYPES } from "@kanbranch/api-client";
import { cardView } from "./views";

/** What a failed write was about, for wording its failure. */
export interface FailedWrite {
  /** Fetches the board the write was on. Only called when the wording needs titles. */
  readonly board: () => Promise<BoardDetail>;
  /** The card the write acted on, if any. */
  readonly cardId?: string | undefined;
}

/**
 * An API failure reworded for agents, who reason by card titles while the API names ids:
 * loops, locked cards and cards changed since they were read are explained by title, and
 * validation failures list their fields.
 * Anything else comes back unchanged.
 */
export async function explainFailure(error: unknown, write: FailedWrite): Promise<unknown> {
  if (!(error instanceof ApiError) || error.problem === undefined) {
    return error;
  }
  const { problem } = error;
  if (problem.type === PROBLEM_TYPES.dependencyCycle && problem.cycle !== undefined) {
    const board = await write.board();
    // Core lists the loop in edge direction, prerequisite first, the first card repeated.
    const titles = problem.cycle.map((id) => titleOf(board, id));
    const message =
      titles.length <= 2
        ? `${titles[0]} can't require itself.`
        : `That would close a loop, each card required by the next: ${titles.join(" -> ")}. Prerequisites can't form loops.`;
    return new Error(message, { cause: error });
  }
  if (problem.type === PROBLEM_TYPES.cardLocked && write.cardId !== undefined) {
    const { title, waitingOn } = cardView(await write.board(), write.cardId);
    return new Error(
      `${title} is locked: it waits on ${waitingOn ?? "its unlock rule"}. This board blocks moving locked cards to a later category, so finish those first, or move it within its category.`,
      { cause: error },
    );
  }
  if (problem.type === PROBLEM_TYPES.cardChanged && write.cardId !== undefined) {
    const card = (await write.board()).cards.find(({ id }) => id === write.cardId);
    const name = card === undefined ? "The card" : `#${card.number} ${card.title}`;
    return new Error(
      `${name} changed since you read it: its title, description or unlock rule is not as it was, so nothing was saved. Read it again with get_card and redo the change on what it says now, or leave revision out to replace it anyway.`,
      { cause: error },
    );
  }
  if (problem.issues !== undefined && problem.issues.length > 0) {
    const issues = problem.issues.map(({ path, message }) =>
      path === "" ? message : `${path}: ${message}`,
    );
    return new Error(`${error.message} ${issues.join("; ")}`, { cause: error });
  }
  return error;
}

function titleOf(board: BoardDetail, cardId: string): string {
  return board.cards.find((card) => card.id === cardId)?.title ?? cardId;
}
