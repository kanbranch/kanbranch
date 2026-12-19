import type { BoardDetail } from "@kanbranch/api-client";
import { useQuery } from "@tanstack/react-query";
import type { MouseEvent, ReactNode } from "react";
import { workspaceCardQuery } from "@/api/queries";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isPendingCard } from "./card-edits";

/** A card a link leads to. */
export interface LinkedCard {
  readonly boardId: string;
  readonly cardId: string;
  readonly number: number;
}

/**
 * A card's number written in text on `board`, such as `#12`, as a link to the card, with its
 * title on hover. The card may be on another board of the workspace. Numbers no card has stay
 * text, as they do while the card is looked up.
 *
 * @param onOpen Opens the card. Opening it in a new tab, with a modifier key or the middle
 *   button, opens its board there instead.
 */
export function CardNumberLink({
  board,
  number,
  onOpen,
  children,
}: {
  board: BoardDetail;
  number: number;
  onOpen: (card: LinkedCard) => void;
  children: ReactNode;
}) {
  const own = board.cards.find((card) => card.number === number && !isPendingCard(card.id));
  const elsewhere = useQuery({
    ...workspaceCardQuery(board.workspaceId, number),
    enabled: own === undefined,
  });
  const card = own ?? elsewhere.data;
  if (card === undefined) {
    return children;
  }

  function open(event: MouseEvent<HTMLAnchorElement>): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    if (card !== undefined) {
      onOpen({ boardId: card.boardId, cardId: card.id, number });
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <a
            href={`/boards/${card.boardId}`}
            aria-label={`#${number} ${card.title}`}
            onClick={open}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{card.title}</TooltipContent>
    </Tooltip>
  );
}
