import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { choiceOf } from "@/lib/choice";

/** How a choice reads: a short label and a sentence on what it means. */
export interface ChoiceText {
  readonly label: string;
  readonly detail: string;
}

/** Radio buttons for one of a few choices, each explained under its label. */
export function ChoiceRadios<Choice extends string>({
  choices,
  text,
  value,
  onChange,
}: {
  choices: readonly Choice[];
  text: Readonly<Record<Choice, ChoiceText>>;
  value: Choice;
  onChange: (choice: Choice) => void;
}) {
  return (
    <RadioGroup value={value} onValueChange={(next) => onChange(choiceOf(String(next), choices))}>
      {choices.map((choice) => (
        <Label key={choice} className="items-start font-normal">
          <RadioGroupItem value={choice} className="mt-0.5" />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium">{text[choice].label}</span>
            <span className="text-muted-foreground">{text[choice].detail}</span>
          </span>
        </Label>
      ))}
    </RadioGroup>
  );
}
