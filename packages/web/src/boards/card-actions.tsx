import type { Card } from "@kanbranch/api-client";
import { KeyRoundIcon } from "lucide-react";
import { createContext, type ReactNode, useContext } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What a card in any board view can ask the page to do. */
export interface CardActions {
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

/** Small button that opens the unlock rule editor for `card`. */
export function EditRuleButton({ card, className }: { card: Card; className?: string }) {
  const { editRule } = useCardActions();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      title="Unlock rule"
      aria-label={`Unlock rule of "${card.title}"`}
      className={cn("text-muted-foreground", className)}
      onClick={() => editRule(card.id)}
    >
      <KeyRoundIcon />
    </Button>
  );
}
