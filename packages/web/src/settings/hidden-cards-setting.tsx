import { SettingRow } from "@/components/setting-row";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_HIDDEN_CARD_LOOK,
  HIDDEN_CARD_LOOKS,
  type HiddenCardLook,
  useHiddenCardLook,
} from "./tree-hidden-cards";

const LOOK_LABELS: Readonly<Record<HiddenCardLook, string>> = {
  faint: "Faint",
  gone: "Not shown",
};

/** How a board's tree shows the cards of the columns the viewer hides there, on their account. */
export function HiddenCardsSetting() {
  const [look, setLook] = useHiddenCardLook();

  return (
    <SettingRow
      id="tree-hidden-cards"
      label="Hidden columns in the tree"
      detail="How the tree shows the cards of the columns you hide there."
      onReset={
        look === DEFAULT_HIDDEN_CARD_LOOK ? undefined : () => setLook(DEFAULT_HIDDEN_CARD_LOOK)
      }
    >
      <Select<HiddenCardLook>
        items={LOOK_LABELS}
        value={look}
        onValueChange={(choice) => {
          if (choice !== null) {
            setLook(choice);
          }
        }}
      >
        <SelectTrigger
          id="tree-hidden-cards"
          aria-describedby="tree-hidden-cards-detail"
          className="font-medium"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end" sideOffset={6} alignItemWithTrigger={false}>
          <SelectGroup>
            {HIDDEN_CARD_LOOKS.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {LOOK_LABELS[choice]}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </SettingRow>
  );
}
