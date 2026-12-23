import { useMatches } from "@tanstack/react-router";
import type { BoardViewName } from "./board-page";

/**
 * The view of a board the page shows, which its route names in `staticData.boardView`, or
 * undefined on other pages. For what shows outside the board page, such as its windows.
 */
export function useShownBoardView(): BoardViewName | undefined {
  return useMatches({
    select: (matches) =>
      matches.findLast(({ staticData }) => staticData.boardView !== undefined)?.staticData
        .boardView,
  });
}
