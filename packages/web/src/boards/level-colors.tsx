import type { LevelColor } from "@kanbranch/api-client";
import { LEVEL_COLOR_NAMES, LEVEL_COLORS } from "@kanbranch/core";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { choiceOf } from "@/lib/choice";
import { cn } from "@/lib/utils";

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

/** The items of a menu that pick a color. None is picked while `color` is undefined. */
export function ColorChoices({
  color,
  closeOnClick = false,
  onColorChange,
}: {
  color: LevelColor | undefined;
  /** Whether picking one closes the menu. */
  closeOnClick?: boolean;
  onColorChange: (color: LevelColor) => void;
}) {
  return (
    <DropdownMenuRadioGroup
      value={color ?? ""}
      onValueChange={(chosen: string) => onColorChange(choiceOf(chosen, LEVEL_COLORS))}
    >
      {LEVEL_COLORS.map((each) => (
        <DropdownMenuRadioItem key={each} value={each} closeOnClick={closeOnClick}>
          <ColorDot color={each} />
          {LEVEL_COLOR_NAMES[each]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/**
 * The color of something named `name`, such as a level or a tag, as a dot that opens a menu of
 * the others.
 */
export function ColorMenu({
  name,
  color,
  disabled,
  onColorChange,
}: {
  name: string;
  color: LevelColor;
  disabled?: boolean;
  onColorChange: (color: LevelColor) => void;
}) {
  const label = `Color of ${name}: ${LEVEL_COLOR_NAMES[color]}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        disabled={disabled}
        render={<Button variant="ghost" size="icon-sm" />}
      >
        <ColorDot color={color} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-36">
        <ColorChoices color={color} onColorChange={onColorChange} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
