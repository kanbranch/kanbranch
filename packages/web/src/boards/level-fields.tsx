import type { BoardDetail, CardScale } from "@kanbranch/api-client";
import { CARD_SCALES } from "@kanbranch/core";
import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SCALE_NAMES } from "./card-levels";
import { LEVEL_TEXT_CLASSES } from "./level-colors";
import { SCALE_ICONS } from "./level-icons";

/**
 * The part of a card's form that picks its priority and complexity from its board's levels, or
 * none. A scale without levels isn't offered.
 */
export function LevelFields({
  board,
  levels,
  onChange,
}: {
  board: BoardDetail;
  /** The level the form has for each scale, or null for none. */
  levels: Readonly<Record<CardScale, string | null>>;
  onChange: (kind: CardScale, levelId: string | null) => void;
}) {
  const offered = CARD_SCALES.filter((kind) => board.scales[kind].levels.length > 0);
  if (offered.length === 0) {
    return null;
  }
  return (
    <div className="grid grid-cols-2 gap-3 border-t pt-4">
      {offered.map((kind) => (
        <LevelField
          key={kind}
          board={board}
          kind={kind}
          levelId={levels[kind]}
          onChange={(levelId) => onChange(kind, levelId)}
        />
      ))}
    </div>
  );
}

function LevelField({
  board,
  kind,
  levelId,
  onChange,
}: {
  board: BoardDetail;
  kind: CardScale;
  levelId: string | null;
  onChange: (levelId: string | null) => void;
}) {
  const id = useId();
  const levels = board.scales[kind].levels;
  const Icon = SCALE_ICONS[kind];
  // A level chosen here and deleted meanwhile shows as none.
  const shownLevel = levels.find((level) => level.id === levelId);
  const shown = shownLevel?.id ?? null;
  const items = [
    { value: null, label: "None" },
    ...levels.map((level) => ({ value: level.id, label: level.name })),
  ];

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{SCALE_NAMES[kind]}</Label>
      <Select<string | null> items={items} value={shown} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <Icon
            aria-hidden
            className={
              shownLevel === undefined
                ? "text-muted-foreground"
                : LEVEL_TEXT_CLASSES[shownLevel.color]
            }
          />
          <SelectValue className={shown === null ? "text-muted-foreground" : undefined} />
        </SelectTrigger>
        <SelectContent sideOffset={6} alignItemWithTrigger={false}>
          <SelectGroup>
            <SelectItem value={null}>None</SelectItem>
          </SelectGroup>
          <SelectSeparator />
          <SelectGroup>
            {levels.map((level) => (
              <SelectItem key={level.id} value={level.id}>
                <Icon aria-hidden className={LEVEL_TEXT_CLASSES[level.color]} />
                {level.name}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
