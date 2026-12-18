import type { Card } from "@kanbranch/api-client";
import { cn } from "@/lib/utils";
import { cardNumberText } from "./card-edits";

/** The card's number, as #12, in muted figures; nothing while the API is still creating it. */
export function CardNumber({ card, className }: { card: Card; className?: string | undefined }) {
  const text = cardNumberText(card);
  return text === undefined ? null : (
    <span className={cn("font-normal text-muted-foreground tabular-nums", className)}>{text}</span>
  );
}
