import type { Card } from "@kanbranch/api-client";
import { PencilIcon } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import { Button } from "@/components/ui/button";
import { isPendingCard } from "./card-edits";

/** What a card in any board view can ask the page to do. */
export interface CardActions {
  /** Opens the dialog that edits or deletes the card. */
  editCard(cardId: string): void;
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
 * Opens `card`'s dialog, from its Edit button or a double click on the card. Undefined for a
 * card the API is still creating, which can't be edited yet.
 */
export function useEditCard(card: Card): (() => void) | undefined {
  const { editCard } = useCardActions();
  return isPendingCard(card.id) ? undefined : () => editCard(card.id);
}

/** Small button that opens `card`'s dialog, on cards that can be edited. */
export function EditCardButton({ card }: { card: Card }) {
  const edit = useEditCard(card);
  if (edit === undefined) {
    return null;
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      title="Edit card (double click)"
      aria-label={`Edit "${card.title}"`}
      className="text-muted-foreground"
      onClick={edit}
    >
      <PencilIcon />
    </Button>
  );
}
