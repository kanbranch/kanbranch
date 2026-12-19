import type { PlacedCard } from "./board-lanes";
import { CardNumber } from "./card-number";
import { CategoryDot } from "./category-dot";

/**
 * A card in a list: its number and title and, on the right, its column or the `detail` that
 * matters more.
 */
export function CardLine({
  placed: { card, column },
  detail = column.name,
}: {
  placed: PlacedCard;
  detail?: string | undefined;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <CategoryDot category={column.category} />
      <CardNumber card={card} className="shrink-0 text-xs" />
      <span className="min-w-0 flex-1 wrap-anywhere">{card.title}</span>
      <span className="max-w-32 shrink-0 truncate text-muted-foreground text-xs">{detail}</span>
    </span>
  );
}
