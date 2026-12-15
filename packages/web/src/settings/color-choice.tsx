import { PipetteIcon } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

const SWATCH = "size-7 cursor-pointer border-input";
const CHOSEN_SWATCH = "outline-2 outline-offset-2 outline-foreground outline-solid";

/**
 * A choice of one color: swatches of the offered ones, then the browser's color picker for any
 * other, which changes `value` while it is dragged.
 */
export function ColorChoice({
  id,
  colors,
  value,
  onChange,
}: {
  /** Its name and description are the elements `id` with `-label` and `-detail` after it. */
  id: string;
  colors: readonly { readonly name: string; readonly color: string }[];
  /** The chosen color, as `#rrggbb`. */
  value: string;
  onChange: (color: string) => void;
}) {
  const offered = colors.some(({ color }) => color === value);

  return (
    <div className="flex items-center gap-4">
      <RadioGroup
        id={id}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-detail`}
        className="grid-cols-6 gap-2.5"
        value={offered ? value : null}
        onValueChange={(color) => onChange(String(color))}
      >
        {colors.map(({ name, color }) => (
          <RadioGroupItem
            key={color}
            value={color}
            aria-label={name}
            title={name}
            className={cn(SWATCH, "after:-inset-1", color === value && CHOSEN_SWATCH)}
            style={{ backgroundColor: color }}
          />
        ))}
      </RadioGroup>
      <label
        title="Pick a color"
        className={cn(
          SWATCH,
          "relative flex shrink-0 items-center justify-center rounded-full border bg-background text-foreground has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
          !offered && CHOSEN_SWATCH,
        )}
      >
        <PipetteIcon aria-hidden className="size-3.5" />
        <input
          type="color"
          aria-label="Pick a color"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );
}
