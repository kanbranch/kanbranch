import type { Card } from "@kanbranch/api-client";
import { KeyRoundIcon, PencilIcon } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isPendingCard } from "./card-edits";

/** What a card in any board view can ask the page to do. */
export interface CardActions {
  /** Opens the card's title, description and deletion. */
  editCard(cardId: string): void;
  /** Opens the unlock rule editor for the card. */
  editRule(cardId: string): void;
}

const CardActionsContext = createContext<CardActions | null>(null);

export function CardActionsProvider({
  actions,
  children,
}: {
  actions: CardActions;
  children: ReactNode;
}) {
  return <CardActionsContext value={actions}>{children}</CardActionsContext>;
}

/**
 * The actions of the board page around this card.
 *
 * @throws Error outside a `CardActionsProvider`.
 */
export function useCardActions(): CardActions {
  const actions = useContext(CardActionsContext);
  if (actions === null) {
    throw new Error("useCardActions needs a CardActionsProvider above it.");
  }
  return actions;
}

/**
 * Small buttons that open `card`'s editor and its unlock rule. A card the API is still
 * creating has none yet.
 */
export function CardButtons({ card, className }: { card: Card; className?: string }) {
  const { editCard, editRule } = useCardActions();
  const buttonClass = cn("text-muted-foreground", className);
  if (isPendingCard(card.id)) {
    return null;
  }
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        title="Edit card"
        aria-label={`Edit "${card.title}"`}
        className={buttonClass}
        onClick={() => editCard(card.id)}
      >
        <PencilIcon />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        title="Unlock rule"
        aria-label={`Unlock rule of "${card.title}"`}
        className={buttonClass}
        onClick={() => editRule(card.id)}
      >
        <KeyRoundIcon />
      </Button>
    </>
  );
}
