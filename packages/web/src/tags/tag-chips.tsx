import type { Tag } from "@kanbranch/api-client";
import { ColorDot } from "@/boards/level-colors";
import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * A card's tags, each a dot in its color, before its name unless `variant` is `dots`, which
 * names them on hover, for small cards such as tree nodes. Shows nothing for a card without tags.
 */
export function TagChips({
  tags,
  variant = "badges",
  className,
}: {
  tags: readonly Tag[];
  variant?: "badges" | "dots";
  className?: string;
}) {
  if (tags.length === 0) {
    return null;
  }
  if (variant === "dots") {
    return (
      <ul
        aria-label="Tags"
        title={tags.map((tag) => tag.name).join(", ")}
        className={cn("flex items-center gap-0.5", className)}
      >
        {tags.map((tag) => (
          <li key={tag.id} className="flex">
            <ColorDot color={tag.color} className="size-2" />
            <span className="sr-only">{tag.name}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul aria-label="Tags" className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}>
      {tags.map((tag) => (
        <li key={tag.id} className={cn(badgeVariants({ variant: "outline" }), "max-w-full")}>
          <ColorDot color={tag.color} className="size-2" />
          <span className="truncate">{tag.name}</span>
        </li>
      ))}
    </ul>
  );
}
