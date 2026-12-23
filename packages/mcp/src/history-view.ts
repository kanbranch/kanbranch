import type { HistoryEntry } from "@kanbranch/api-client";
import { actorText, changeDetails, changeHeadline, lineText } from "@kanbranch/core";
import { z } from "zod";

// A board's history as get_board_history answers it: each change in the words the web app uses.

const changeSchema = z.object({
  id: z.string(),
  at: z.string(),
  by: z.string().describe("Who made it, ending in (agent) for an agent."),
  change: z.string().describe('What they did, e.g. "moved #12 Login from To do to Done".'),
  details: z.array(z.string()).optional().describe("What an edit changed, a line each."),
});

export const boardHistorySchema = z.object({
  changes: z.array(changeSchema).describe("Newest first."),
  more: z.boolean().describe("Whether there are older ones: give the last id as before."),
});

export type BoardHistory = z.infer<typeof boardHistorySchema>;

/**
 * The first `limit` changes of a board's history in words.
 *
 * @param entries What the API gave, newest first, which may be more than `limit`, to tell whether
 *   there is more.
 */
export function boardHistory(entries: readonly HistoryEntry[], limit: number): BoardHistory {
  return {
    changes: entries.slice(0, limit).map(({ id, at, actor, change }) => {
      const details = changeDetails(change).map(lineText);
      return {
        id,
        at,
        by: actorText(actor),
        change: lineText(changeHeadline(change)),
        ...(details.length > 0 && { details }),
      };
    }),
    more: entries.length > limit,
  };
}
