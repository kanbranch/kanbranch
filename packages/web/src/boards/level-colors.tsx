import type { LevelColor } from "@kanbranch/api-client";
import { cn } from "@/lib/utils";

/** What each level color is called, for people. */
export const LEVEL_COLOR_NAMES: Readonly<Record<LevelColor, string>> = {
  gray: "Gray",
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  teal: "Teal",
  blue: "Blue",
  purple: "Purple",
  pink: "Pink",
};

/** Icons in each level color. Whole class names, so Tailwind finds them. */
export const LEVEL_TEXT_CLASSES: Readonly<Record<LevelColor, string>> = {
  gray: "text-level-gray",
  red: "text-level-red",
  orange: "text-level-orange",
  yellow: "text-level-yellow",
  green: "text-level-green",
  teal: "text-level-teal",
  blue: "text-level-blue",
  purple: "text-level-purple",
  pink: "text-level-pink",
};

const LEVEL_FILL_CLASSES: Readonly<Record<LevelColor, string>> = {
  gray: "bg-level-gray",
  red: "bg-level-red",
  orange: "bg-level-orange",
  yellow: "bg-level-yellow",
  green: "bg-level-green",
  teal: "bg-level-teal",
  blue: "bg-level-blue",
  purple: "bg-level-purple",
  pink: "bg-level-pink",
};

/** A dot in a level color, beside the level or color it stands for. */
export function ColorDot({ color, className }: { color: LevelColor; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 shrink-0 rounded-full",
        LEVEL_FILL_CLASSES[color],
        className,
      )}
    />
  );
}
