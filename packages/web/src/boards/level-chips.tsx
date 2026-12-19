import type { CardScale } from "@kanbranch/api-client";
import { FlagIcon, GaugeIcon, type LucideIcon } from "lucide-react";
import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { type CardLevel, SCALE_NAMES } from "./card-levels";

const SCALE_ICONS: Readonly<Record<CardScale, LucideIcon>> = {
  priority: FlagIcon,
  complexity: GaugeIcon,
};

/**
 * The levels a card is rated with, each with its scale's icon, which screen readers hear as
 * "Priority: High". Shows nothing for a card without levels.
 *
 * @param compact Plain text instead of badges, for small cards such as tree nodes.
 */
export function LevelChips({
  levels,
  compact = false,
  className,
}: {
  levels: readonly CardLevel[];
  compact?: boolean;
  className?: string;
}) {
  if (levels.length === 0) {
    return null;
  }
  return (
    <ul className={cn("flex min-w-0 flex-wrap items-center gap-1", className)}>
      {levels.map(({ kind, level }) => {
        const Icon = SCALE_ICONS[kind];
        return (
          <li
            key={kind}
            title={`${SCALE_NAMES[kind]}: ${level.name}`}
            className={cn(
              compact
                ? "flex min-w-0 items-center gap-0.5 [&_svg]:size-3"
                : badgeVariants({ variant: "outline" }),
            )}
          >
            <Icon aria-hidden />
            <span className="sr-only">{SCALE_NAMES[kind]}: </span>
            <span className="truncate">{level.name}</span>
          </li>
        );
      })}
    </ul>
  );
}
